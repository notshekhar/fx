/**
 * This machine as another oren works on it: its core and its workspace host
 * over one WebSocket.
 *
 * It listens on loopback only. oren's Tailscale process brings the user's own
 * machines to it and proves it did with a shared secret, so no other program
 * here can use the port; each machine then shows the token it was given when
 * it paired. A request with an `Origin` is a web page's, and never answered.
 */
import { timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";

import { WebSocketServer, type WebSocket } from "ws";

import { HOST_CHANNELS } from "../hostProtocol.js";
import { readThread, threadVersions } from "../store/threadCopy.js";
import type { PairedDeviceRow, Store } from "../store/index.js";
import type { ReceivedFiles } from "./fileTransfer.js";
import { endWhenSilent } from "./heartbeat.js";
import { hashToken, newDeviceToken, type PairingCodes } from "./pairing.js";
import {
  encodeFrame,
  MACHINE_METHODS,
  MACHINE_PATH,
  MACHINES_PROTOCOL,
  PAIR_PATH,
  PROTOCOL_HEADER,
  SECRET_HEADER,
  SOCKET_PATH,
  WORKSPACE_PREFIX,
  type EventFrame,
  type FileChunk,
  type MachineIdentity,
  type PairAnswer,
  type PairRequest,
  type RequestFrame,
  type SyncAnswer,
} from "./protocol.js";

/** A pairing request is a code and a name. */
const PAIR_MAX_BYTES = 4 * 1024;
/** A message carries its images, base64 and all. */
const FRAME_MAX_BYTES = 128 * 1024 * 1024;
/** News left unsent to a machine too slow for it. Past this it is cut off, and catches up when it reconnects. */
const UNSENT_MAX_BYTES = 64 * 1024 * 1024;
/** Smaller frames, such as a streamed word, cost more to compress than they save. */
const COMPRESS_FROM_BYTES = 1024;

/** A thread asking the person something, and that being settled. */
const ASKS: ReadonlySet<unknown> = new Set(["prompt", "prompt-settled"]);

/** The core and the workspace host, as this server needs them. */
export interface ServedMachine {
  call(method: string, params: unknown): Promise<unknown>;
  /** Files, git and terminals; refuses a method another machine may not use. */
  workspace(method: string, params: unknown): Promise<unknown>;
  running(sessionId: string): Promise<boolean>;
}

export interface MachineServerOptions {
  readonly machine: ServedMachine;
  readonly store: Store;
  readonly identity: () => MachineIdentity;
  readonly secret: string;
  readonly codes: PairingCodes;
  readonly files: ReceivedFiles;
  /** A device paired, connected or left. */
  readonly changed: () => void;
}

interface Connection {
  readonly socket: WebSocket;
  readonly device: PairedDeviceRow;
  /** The threads whose events it wants. */
  follows: ReadonlySet<string>;
  /** The threads whose terminals it uses. */
  readonly terminals: Set<string>;
}

export class MachineServer {
  readonly #options: MachineServerOptions;
  readonly #connections = new Set<Connection>();
  readonly #sockets = new WebSocketServer({
    noServer: true,
    maxPayload: FRAME_MAX_BYTES,
    perMessageDeflate: { threshold: COMPRESS_FROM_BYTES },
  });
  #server: Server | null = null;

  constructor(options: MachineServerOptions) {
    this.#options = options;
  }

  /** Starts listening; resolves with the loopback port. */
  async start(): Promise<number> {
    const server = createServer((request, response) => void this.#answer(request, response));
    server.on("upgrade", (request, socket, head) => {
      // Not 401: that tells a paired machine it was removed.
      if (!this.#fromTailnet(request)) return refuseUpgrade(socket, "403 Forbidden");
      const device = new URL(request.url ?? "/", "http://oren").pathname === SOCKET_PATH ? this.#deviceOf(request) : undefined;
      if (!device) return refuseUpgrade(socket, "401 Unauthorized");
      if (request.headers[PROTOCOL_HEADER] !== String(MACHINES_PROTOCOL)) return refuseUpgrade(socket, "426 Upgrade Required");
      this.#sockets.handleUpgrade(request, socket, head, (ws) => this.#accept(ws, device));
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
    this.#server = server;
    return (server.address() as AddressInfo).port;
  }

  /** Resolves once every connection has closed, so nothing here touches the store afterwards. */
  async stop(): Promise<void> {
    const server = this.#server;
    this.#server = null;
    await Promise.all(
      [...this.#connections].map(({ socket }) => {
        const closed = once(socket, "close");
        socket.terminate();
        return closed;
      }),
    );
    if (!server) return;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }

  connected(deviceId: string): boolean {
    return [...this.#connections].some(({ device }) => device.id === deviceId);
  }

  /** Ends a device's connections: it was removed. */
  drop(deviceId: string): void {
    for (const { device, socket } of this.#connections) if (device.id === deviceId) socket.terminate();
  }

  /** News from core: what a thread says to who follows it, everything else (it started, ended, needs the person) to all. */
  notify(method: string, params: unknown): void {
    const { sessionId, part } = (params ?? {}) as { sessionId?: unknown; part?: { type?: unknown } };
    const followed = method === "session.event" && !ASKS.has(part?.type);
    this.#send({ event: "notification", method, params }, ({ follows }) => !followed || follows.has(String(sessionId)));
  }

  /** Output from the workspace host. A terminal's goes only to the machine that opened it. */
  workspaceEvent(channel: string, payload: unknown): void {
    if (channel === HOST_CHANNELS.remoteTerminal) {
      const threadId = String((payload as { threadId?: unknown }).threadId);
      this.#send({ event: "workspace", channel: HOST_CHANNELS.terminal, payload }, ({ terminals }) => terminals.has(threadId));
      return;
    }
    if (channel !== HOST_CHANNELS.terminal) this.#send({ event: "workspace", channel, payload }, () => true);
  }

  #send(frame: EventFrame, wanted: (connection: Connection) => boolean): void {
    const receivers = [...this.#connections].filter(wanted);
    if (receivers.length === 0) return;
    const text = encodeFrame(frame);
    for (const { socket } of receivers) {
      if (socket.bufferedAmount > UNSENT_MAX_BYTES) socket.terminate();
      else socket.send(text);
    }
  }

  async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { pathname } = new URL(request.url ?? "/", "http://oren");
    if (!this.#fromTailnet(request)) return reply(response, 403, { error: "forbidden" });
    if (request.method === "GET" && pathname === MACHINE_PATH) return reply(response, 200, this.#options.identity());
    if (request.method === "POST" && pathname === PAIR_PATH) return this.#pair(request, response);
    reply(response, 404, { error: "not found" });
  }

  async #pair(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { codes, store, identity, changed } = this.#options;
    const asked = await readPairRequest(request);
    if (!asked) return reply(response, 400, { error: "That isn't a pairing request." });
    if (!codes.redeem(asked.code)) {
      return reply(response, 403, { error: "That code is wrong or has expired. Show a new one on the other machine and try again." });
    }
    const token = newDeviceToken();
    store.machines.pair(asked.device, hashToken(token));
    // A device pairing again gets a new token; its old connection ends with the old one.
    this.drop(asked.device.id);
    reply(response, 200, { machine: identity(), token } satisfies PairAnswer);
    changed();
  }

  #fromTailnet(request: IncomingMessage): boolean {
    const given = Buffer.from(String(request.headers[SECRET_HEADER] ?? ""));
    const secret = Buffer.from(this.#options.secret);
    return request.headers.origin === undefined && given.length === secret.length && timingSafeEqual(given, secret);
  }

  #deviceOf(request: IncomingMessage): PairedDeviceRow | undefined {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
    return token ? this.#options.store.machines.deviceByToken(hashToken(token)) : undefined;
  }

  #accept(socket: WebSocket, device: PairedDeviceRow): void {
    const connection: Connection = { socket, device, follows: new Set(), terminals: new Set() };
    this.#connections.add(connection);
    // One that went to sleep must not count as connected, and keep this machine awake for nobody.
    endWhenSilent(socket);
    socket.on("message", (data) => void this.#handle(connection, String(data)));
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      this.#connections.delete(connection);
      this.#options.changed();
    });
    this.#options.changed();
  }

  async #handle(connection: Connection, text: string): Promise<void> {
    let frame: RequestFrame;
    try {
      frame = JSON.parse(text) as RequestFrame;
    } catch {
      return;
    }
    try {
      const result = await this.#call(connection, frame.method, frame.params ?? {});
      connection.socket.send(encodeFrame({ id: frame.id, result: result ?? null }));
    } catch (error) {
      connection.socket.send(encodeFrame({ id: frame.id, error: error instanceof Error ? error.message : String(error) }));
    }
  }

  #call(connection: Connection, method: string, params: unknown): Promise<unknown> | unknown {
    const { machine, store, files } = this.#options;
    switch (method) {
      case MACHINE_METHODS.follow:
        connection.follows = new Set((params as { sessionIds: string[] }).sessionIds);
        return true;
      case MACHINE_METHODS.thread: {
        const { sessionId, since } = params as { sessionId: string; since?: number };
        return readThread(store.db, sessionId, since);
      }
      case MACHINE_METHODS.sync:
        return this.#sync((params as { threads: Record<string, string> }).threads);
      case MACHINE_METHODS.receiveFile:
        return files.write(params as FileChunk);
    }
    if (!method.startsWith(WORKSPACE_PREFIX)) return machine.call(method, params);
    const name = method.slice(WORKSPACE_PREFIX.length);
    // Any call about a terminal, not only opening it: after a reconnect the shell is already there.
    if (name.startsWith("pty.")) connection.terminals.add(String((params as { threadId?: unknown }).threadId));
    return machine.workspace(name, params);
  }

  /** What a copy missed while it was away. */
  async #sync(threads: Readonly<Record<string, string>>): Promise<SyncAnswer> {
    const { store, machine } = this.#options;
    const changed: string[] = [];
    const gone: string[] = [];
    const running: string[] = [];
    const seen = new Set<string>();
    const versionOf = threadVersions(store.db);
    const visit = async (id: string, copied: string | undefined): Promise<void> => {
      if (seen.has(id)) return;
      seen.add(id);
      const version = versionOf(id);
      if (!version) {
        gone.push(id);
        return;
      }
      if (version !== copied) changed.push(id);
      if (await machine.running(id)) running.push(id);
      for (const child of store.sessions.children(id)) await visit(child.id, threads[child.id]);
    };
    for (const [id, copied] of Object.entries(threads)) await visit(id, copied);
    return { changed, gone, running };
  }
}

function refuseUpgrade(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
}

async function readPairRequest(request: IncomingMessage): Promise<PairRequest | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > PAIR_MAX_BYTES) return null;
    chunks.push(chunk);
  }
  try {
    const { code, device } = JSON.parse(Buffer.concat(chunks).toString()) as Partial<PairRequest>;
    if (typeof code !== "string" || typeof device?.id !== "string" || typeof device.name !== "string") return null;
    return { code, device: { id: device.id, name: device.name.slice(0, 100) } };
  } catch {
    return null;
  }
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}
