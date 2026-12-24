/** A live WebSocket, Socket.IO or UDP connection, as a list of what went each way. */
import { createSocket, type Socket } from "node:dgram";

import type { HeaderPair, SocketFrame, SocketStatus } from "@oren/api-client";
import WebSocket, { type RawData } from "ws";

import { hexText, parsedJson, payloadOf, shownBytes } from "./messages.js";
import { toWire } from "./textEncoding.js";

const CONNECT_TIMEOUT_MS = 30_000;
const MAX_MESSAGE = 64 * 1024 * 1024;
/** How much of one message is shown. */
const MAX_SHOWN = 256 * 1024;

export interface SocketNews {
  readonly status: SocketStatus;
  readonly frames: readonly SocketFrame[];
}

export interface OutgoingMessage {
  readonly type: string;
  readonly data: string;
  readonly event: string;
}

export interface SocketSession {
  send(message: OutgoingMessage): void;
  close(): void;
}

/** Numbers and times what happens on a connection, and says so. */
class Timeline {
  readonly #opened = performance.now();
  readonly #tell: (news: SocketNews) => void;
  #count = 0;
  status: SocketStatus = "connecting";

  constructor(tell: (news: SocketNews) => void) {
    this.#tell = tell;
  }

  add(direction: SocketFrame["direction"], text: string, more: Partial<Pick<SocketFrame, "binary" | "size" | "event">> = {}): void {
    this.#count += 1;
    const frame: SocketFrame = {
      index: this.#count,
      offsetMs: Math.round(performance.now() - this.#opened),
      direction,
      text: text.slice(0, MAX_SHOWN),
      binary: false,
      size: Buffer.byteLength(text),
      event: null,
      ...more,
    };
    this.#tell({ status: this.status, frames: [frame] });
  }

  /** The first end counts: what a closed connection says later is noise. */
  become(status: SocketStatus, text: string): void {
    if (this.status === "closed" || this.status === "failed") return;
    this.status = status;
    this.add("system", text);
  }
}

function assertOpen({ status }: Timeline): void {
  if (status !== "open") throw new Error("It isn't connected.");
}

export function openWebSocket(url: string, headers: readonly HeaderPair[], socketIO: boolean, tell: (news: SocketNews) => void): SocketSession {
  const target = new URL(url.replace(/^http/i, "ws"));
  if (!/^wss?:$/.test(target.protocol)) throw new Error("A WebSocket's URL starts with ws:// or wss://.");
  const timeline = new Timeline(tell);
  const packets = socketIO ? new SocketIoPackets(target, timeline) : null;
  const protocols = headers.filter(([name]) => name.toLowerCase() === "sec-websocket-protocol").flatMap(([, value]) => value.split(",").map((entry) => entry.trim()));
  const kept = headers.filter(([name]) => name.toLowerCase() !== "sec-websocket-protocol").map(([name, value]) => [name, toWire(value)]);
  timeline.add("system", `Connecting to ${target.href}`);
  const socket = new WebSocket(target, protocols, { headers: Object.fromEntries(kept), handshakeTimeout: CONNECT_TIMEOUT_MS, maxPayload: MAX_MESSAGE });
  socket.on("open", () => {
    // Socket.IO has a hello of its own; before it, what is sent is lost.
    if (!packets) timeline.become("open", socket.protocol ? `Connected · ${socket.protocol}` : "Connected");
  });
  socket.on("message", (data: RawData, binary: boolean) => {
    const bytes = asBuffer(data);
    if (packets && !binary) packets.receive(bytes.toString("utf8"), socket);
    else timeline.add("received", ...frameOf(bytes, binary));
  });
  socket.on("unexpected-response", (_request, { statusCode, statusMessage }) => {
    timeline.become("failed", `The server answered ${statusCode} ${statusMessage ?? ""} instead of opening a WebSocket.`);
    socket.terminate();
  });
  socket.on("error", (error) => timeline.become("failed", error.message || "The connection failed."));
  socket.on("close", (code, reason) => timeline.become("closed", ["Closed", String(code), reason.toString()].filter(Boolean).join(" · ")));
  return {
    send(message) {
      assertOpen(timeline);
      if (packets) return packets.send(message, socket);
      const payload = payloadOf(message.type, message.data);
      socket.send(payload);
      timeline.add("sent", ...frameOf(Buffer.from(payload), message.type === "hex"));
    },
    close() {
      if (packets && timeline.status === "open") socket.send(packets.goodbye);
      timeline.become("closed", "Disconnected");
      if (socket.readyState === WebSocket.CONNECTING) socket.terminate();
      else socket.close(1000);
    },
  };
}

function asBuffer(data: RawData): Buffer {
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.isBuffer(data) ? data : Buffer.from(data);
}

function frameOf(bytes: Buffer, forceBinary: boolean): [string, { binary: boolean; size: number }] {
  const { text, binary } = forceBinary ? { text: hexText(bytes.subarray(0, MAX_SHOWN)), binary: true } : shownBytes(bytes, MAX_SHOWN);
  return [text, { binary, size: bytes.length }];
}

/** Socket.IO v4 over one WebSocket: its handshake, heartbeat, and events as JSON lists. */
class SocketIoPackets {
  readonly #timeline: Timeline;
  readonly #prefix: string;

  /** Points the URL at the Engine.IO endpoint; a path in it was the namespace. */
  constructor(url: URL, timeline: Timeline) {
    this.#timeline = timeline;
    const own = url.pathname.includes("socket.io");
    this.#prefix = own || url.pathname === "/" ? "" : `${url.pathname},`;
    if (!own) url.pathname = "/socket.io/";
    url.searchParams.set("EIO", "4");
    url.searchParams.set("transport", "websocket");
  }

  get goodbye(): string {
    return `41${this.#prefix}`;
  }

  send({ data, event }: OutgoingMessage, socket: WebSocket): void {
    const name = event || "message";
    const packet = JSON.stringify(data === "" ? [name] : [name, parsedJson(data) ?? data]);
    socket.send(`42${this.#prefix}${packet}`);
    this.#timeline.add("sent", data, { event: name });
  }

  receive(packet: string, socket: WebSocket): void {
    if (packet.startsWith("0")) return socket.send(`40${this.#prefix}`);
    if (packet === "2") return socket.send("3");
    const kind = packet.slice(0, 2);
    const body = packet.slice(2).replace(/^\/[^,]*,/, "");
    if (kind === "40") this.#timeline.become("open", "Connected · Socket.IO");
    else if (kind === "41") this.#timeline.add("system", "The server ended the Socket.IO session");
    else if (kind === "44") this.#refused(body, socket);
    else if (kind === "42" || kind === "43") this.#event(kind === "43", body, packet.length);
    else this.#timeline.add("received", packet);
  }

  #refused(body: string, socket: WebSocket): void {
    this.#timeline.become("failed", `Socket.IO refused: ${body}`);
    socket.close(1000);
  }

  #event(acknowledges: boolean, body: string, size: number): void {
    const values = parsedJson(body.replace(/^\d+/, ""));
    if (!Array.isArray(values)) return this.#timeline.add("received", body, { size });
    const [name, ...rest] = acknowledges ? ["ack", ...(values as unknown[])] : (values as unknown[]);
    const shown = rest.length === 1 ? rest[0] : rest;
    this.#timeline.add("received", typeof shown === "string" ? shown : JSON.stringify(shown), { size, event: String(name) });
  }
}

/** The host and port of a UDP request's URL, whose scheme may be left out. */
export function udpTarget(url: string): { readonly host: string; readonly port: number } {
  const [, bracketed, plain, port] = /^(?:udp:\/\/)?(?:\[([^\]]+)\]|([^:/]+)):(\d+)\/?$/i.exec(url.trim()) ?? [];
  const number = Number(port);
  if (!port || number < 1 || number > 65_535) throw new Error("A UDP address is a host and a port, like 127.0.0.1:4010.");
  return { host: (bracketed ?? plain)!, port: number };
}

export function openUdp(url: string, tell: (news: SocketNews) => void): SocketSession {
  const { host, port } = udpTarget(url);
  const timeline = new Timeline(tell);
  const socket: Socket = createSocket(host.includes(":") ? "udp6" : "udp4");
  timeline.add("system", `Opening UDP to ${host}:${port}`);
  socket.on("message", (bytes) => timeline.add("received", ...frameOf(bytes, false)));
  socket.on("error", (error) => timeline.become("failed", error.message));
  socket.connect(port, host, (error?: Error) => {
    if (error) timeline.become("failed", error.message);
    else timeline.become("open", "Ready. Replies show up here.");
  });
  return {
    send({ type, data }) {
      assertOpen(timeline);
      const payload = Buffer.from(payloadOf(type, data));
      socket.send(payload, (error) => error && timeline.add("system", `Couldn't send: ${error.message}`));
      timeline.add("sent", ...frameOf(payload, type === "hex"));
    },
    close() {
      if (timeline.status !== "failed" && timeline.status !== "closed") socket.close();
      timeline.become("closed", "Closed");
    },
  };
}
