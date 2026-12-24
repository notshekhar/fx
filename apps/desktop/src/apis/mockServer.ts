/**
 * A server on this machine that answers for a collection: each request is a
 * route, its examples are the answers. HTTP, WebSockets and UDP share a port.
 */
import { randomUUID } from "node:crypto";
import { createSocket, type RemoteInfo, type Socket as UdpSocket } from "node:dgram";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import type { Duplex } from "node:stream";

import type { HeaderPair, MockClient, MockLogEntry, MockSettings, RequestDraft, SocketMessage } from "@oren/api-client";
import { EMPTY_SOCKET_MOCK } from "@oren/api-client";
import { WebSocketServer, type WebSocket } from "ws";

import { CookieJar } from "./cookies.js";
import { headerOf, pairsOf, reasonFor, sendRaw } from "./httpSend.js";
import { payloadOf, shownBytes } from "./messages.js";
import { answerCall, type MockAnswer, type RecordedAnswer } from "./mockAnswer.js";
import { matchesFor, messageMatches, routesOf, type IncomingCall, type MockRoute, type RouteMatch } from "./mockRoutes.js";
import { renderTemplate, type TemplateContext } from "./mockTemplate.js";
import { toWire } from "./textEncoding.js";

const LOCAL = "127.0.0.1";
const MAX_REQUEST = 64 * 1024 * 1024;
const LOG_KEPT = 500;
const LOGGED_REQUEST = 64 * 1024;
const LOGGED_RESPONSE = 256 * 1024;
/** Headers about one connection, which don't carry over to the next. */
const HOP_HEADERS = new Set(["host", "connection", "content-length", "content-encoding", "transfer-encoding", "accept-encoding", "keep-alive", "origin", "referer"]);

export interface MockSourceRequest {
  readonly path: string;
  readonly draft: RequestDraft;
}

export interface MockDeps {
  readonly name: string;
  readonly settings: MockSettings;
  readonly requests: () => Promise<readonly MockSourceRequest[]>;
  /** A request's variables, by its path. */
  readonly lookup: (path: string) => Promise<(name: string) => string | undefined>;
  /** `forwardTo` with its variables filled in; null when nothing is forwarded. */
  readonly forwardTo: () => Promise<string | null>;
  readonly recorded: (path: string) => RecordedAnswer | null;
  readonly changed: () => void;
}

interface Client extends MockClient {
  readonly socket: WebSocket;
  readonly route: MockRoute;
}

type LogInput = Pick<MockLogEntry, "method" | "path" | "status" | "source"> & Partial<MockLogEntry>;

export class MockServer {
  readonly #deps: MockDeps;
  readonly #server: Server;
  readonly #sockets = new WebSocketServer({ noServer: true });
  readonly #clients = new Map<string, Client>();
  readonly #timers = new Set<NodeJS.Timeout>();
  #udp: UdpSocket | null = null;
  #log: MockLogEntry[] = [];

  private constructor(deps: MockDeps) {
    this.#deps = deps;
    this.#server = createServer((request, response) => void this.#handle(request, response));
    this.#server.on("upgrade", (request, socket, head) => void this.#upgrade(request, socket, head));
  }

  static async start(deps: MockDeps): Promise<MockServer> {
    const mock = new MockServer(deps);
    const { port, lan } = deps.settings;
    const host = lan ? "0.0.0.0" : LOCAL;
    await new Promise<void>((resolve, reject) => {
      mock.#server.once("error", (error: NodeJS.ErrnoException) =>
        reject(new Error(error.code === "EADDRINUSE" ? `Port ${port} is already in use. Pick another one.` : error.message)),
      );
      mock.#server.listen(port, host, resolve);
    });
    mock.#listenUdp(port, host);
    return mock;
  }

  get log(): readonly MockLogEntry[] {
    return this.#log;
  }

  get clients(): MockClient[] {
    return [...this.#clients.values()].map(({ id, path, connectedAt }) => ({ id, path, connectedAt }));
  }

  clearLog(): void {
    this.#log = [];
    this.#deps.changed();
  }

  stop(): void {
    for (const timer of this.#timers) clearTimeout(timer);
    for (const { socket } of this.#clients.values()) socket.terminate();
    this.#clients.clear();
    this.#sockets.close();
    this.#udp?.close();
    this.#udp = null;
    this.#server.close();
    this.#server.closeAllConnections();
  }

  #later(delayMs: number, work: () => void): void {
    const timer = setTimeout(() => {
      this.#timers.delete(timer);
      work();
    }, delayMs);
    this.#timers.add(timer);
  }

  #record(entry: LogInput): void {
    const blank = { durationMs: 0, route: null, requestPath: null, note: null, requestHeaders: [], requestBody: "", responseHeaders: [], responseBody: "" };
    this.#log = [{ id: randomUUID(), at: Date.now(), ...blank, ...entry }, ...this.#log].slice(0, LOG_KEPT);
    this.#deps.changed();
  }

  // HTTP

  async #handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const started = performance.now();
    try {
      const call = await readCall(request);
      const answer = await this.#answer(call);
      const headers = [...answer.headers, ...this.#extraHeaders(call, answer)];
      this.#later((answer.delayMs ?? 0) + this.#deps.settings.delayMs, () => {
        this.#write(response, call, answer, headers);
        this.#record({
          method: call.method,
          path: request.url ?? call.path,
          status: answer.status,
          source: answer.source,
          durationMs: Math.round(performance.now() - started),
          route: answer.route?.label ?? null,
          requestPath: answer.route?.path ?? null,
          note: answer.note ?? null,
          requestHeaders: call.headers,
          requestBody: call.body.slice(0, LOGGED_REQUEST),
          responseHeaders: headers,
          responseBody: shownBytes(answer.body, LOGGED_RESPONSE).text,
        });
      });
    } catch (error) {
      if (!response.headersSent) response.writeHead(500, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
    }
  }

  async #answer(call: IncomingCall): Promise<MockAnswer> {
    const routes = routesOf(await this.#deps.requests());
    const target = await this.#deps.forwardTo();
    const matched = matchesFor(routes, call.path).map(({ route }) => route.path);
    const lookups = new Map(await Promise.all(matched.map(async (path) => [path, await this.#deps.lookup(path)] as const)));
    return answerCall(call, routes, {
      name: this.#deps.name,
      settings: this.#deps.settings,
      lookup: (path) => lookups.get(path) ?? (() => undefined),
      recorded: this.#deps.recorded,
      forward: target === null ? null : (forwarded) => forwardCall(forwarded, target),
    });
  }

  #extraHeaders(call: IncomingCall, { source }: MockAnswer): HeaderPair[] {
    const mark: HeaderPair = ["X-Mock-Source", source];
    if (!this.#deps.settings.cors) return [mark];
    return [
      mark,
      ["Access-Control-Allow-Origin", headerOf(call.headers, "origin") ?? "*"],
      ["Access-Control-Allow-Credentials", "true"],
      ["Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD"],
      ["Access-Control-Allow-Headers", headerOf(call.headers, "access-control-request-headers") ?? "*"],
      ["Access-Control-Expose-Headers", "*"],
    ];
  }

  #write(response: ServerResponse, { method }: IncomingCall, { status, body, events }: MockAnswer, headers: readonly HeaderPair[]): void {
    for (const [name, value] of headers) {
      // Several cookies are several headers; anything else said twice, the last says.
      if (name.toLowerCase() === "set-cookie") response.appendHeader(name, toWire(value));
      else response.setHeader(name, toWire(value));
    }
    response.writeHead(status, reasonFor(status));
    if (method === "HEAD") response.end();
    else if (events) this.#stream(response, events, 0);
    else response.end(body);
  }

  #stream(response: ServerResponse, events: NonNullable<MockAnswer["events"]>, index: number): void {
    const { blocks, render, intervalMs, loop } = events;
    if (response.destroyed || blocks.length === 0 || (index >= blocks.length && !loop)) return void response.end();
    response.write(render(blocks[index % blocks.length]!));
    this.#later(intervalMs, () => this.#stream(response, events, index + 1));
  }

  // WebSockets

  async #upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const call = callOf(request, "");
    const routes = routesOf(await this.#deps.requests()).filter(({ method }) => method === "WS");
    const match = matchesFor(routes, call.path)[0];
    if (!match) {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      this.#record({ method: "WS", path: call.path, status: 404, source: "not-found" });
      return;
    }
    const lookup = await this.#deps.lookup(match.route.path);
    this.#sockets.handleUpgrade(request, socket, head, (client) => this.#connect(client, call, match, lookup));
  }

  #connect(socket: WebSocket, call: IncomingCall, { route, params }: RouteMatch, lookup: TemplateContext["lookup"]): void {
    const client: Client = { id: randomUUID(), path: call.path, connectedAt: Date.now(), socket, route };
    const context: TemplateContext = { call, params, lookup };
    const note = (text: string, status: number) => this.#record({ ...socketEntry("WS", call.path, route.path), route: route.label, note: text, status });
    this.#clients.set(client.id, client);
    note("connected", 101);
    socket.on("error", () => socket.terminate());
    socket.on("close", () => this.#clients.delete(client.id) && note("disconnected", 0));
    socket.on("message", (data: Buffer, binary: boolean) => {
      const shown = shownBytes(data);
      this.#reply("WS", { text: binary && !shown.binary ? data.toString("hex") : shown.text, binary }, client, context, (reply) => sendTo(socket, reply));
    });
    for (const message of route.draft.socketMock.onConnect) sendTo(socket, { ...message, data: renderTemplate(message.data, context) });
  }

  /** Answers a message with the first reply that fits it, or sends it back. */
  #reply(
    kind: "WS" | "UDP",
    message: { readonly text: string; readonly binary: boolean },
    from: { readonly path: string; readonly route: Pick<MockRoute, "path" | "draft"> | null },
    context: TemplateContext,
    send: (reply: Pick<SocketMessage, "type" | "data">) => void,
  ): void {
    const { echo, replies } = from.route?.draft.socketMock ?? EMPTY_SOCKET_MOCK;
    const rule = replies.find(({ enabled, match }) => enabled && messageMatches(message.text, match));
    const echoed = echo ? { type: message.binary ? "hex" : "text", data: message.text } : null;
    const reply = rule ? { type: rule.type, data: renderTemplate(rule.data, { ...context, message: message.text }) } : echoed;
    if (reply) this.#later((rule?.delayMs ?? 0) + this.#deps.settings.delayMs, () => send(reply));
    this.#record({
      ...socketEntry(kind, from.path, from.route?.path ?? null),
      status: reply ? 200 : 204,
      note: rule ? `reply when ${rule.match || "anything"}` : reply ? "echo" : "no reply",
      requestBody: message.text,
      responseBody: reply?.data ?? "",
    });
  }

  /** Sends a message to every connected client. */
  broadcast(type: string, data: string): number {
    for (const { socket } of this.#clients.values()) sendTo(socket, { type, data });
    this.#record({ ...socketEntry("WS", `${this.#clients.size} clients`, null), note: "sent to all", status: 200, responseBody: data });
    return this.#clients.size;
  }

  // UDP

  #listenUdp(port: number, host: string): void {
    const socket = createSocket("udp4");
    // Another program may have the port for UDP; HTTP works all the same.
    socket.on("error", () => socket.close());
    socket.on("close", () => (this.#udp = this.#udp === socket ? null : this.#udp));
    socket.on("message", (data, from) => void this.#datagram(socket, data, from));
    socket.bind(port, host);
    this.#udp = socket;
  }

  async #datagram(socket: UdpSocket, data: Buffer, { address, port }: RemoteInfo): Promise<void> {
    const message = shownBytes(data);
    const requests = (await this.#deps.requests()).filter(({ draft }) => draft.type === "udp");
    // They share the port, so the message says which one it is for.
    const owner = requests.find(({ draft }) => draft.socketMock.replies.some(({ enabled, match }) => enabled && messageMatches(message.text, match))) ?? requests[0] ?? null;
    const path = `${address}:${port}`;
    const call: IncomingCall = { method: "UDP", path, query: new URLSearchParams(), headers: [], body: message.text };
    const lookup = owner ? await this.#deps.lookup(owner.path) : () => undefined;
    this.#reply("UDP", message, { path, route: owner }, { call, params: {}, lookup }, (reply) => {
      if (this.#udp === socket) socket.send(safePayload(reply), port, address);
    });
  }
}

function socketEntry(method: "WS" | "UDP", path: string, requestPath: string | null) {
  return { method, path, requestPath, source: "socket" } as const;
}

/** Bad hex in an example is sent as the text it is. */
function safePayload({ type, data }: Pick<SocketMessage, "type" | "data">): Buffer | string {
  try {
    return payloadOf(type, data);
  } catch {
    return data;
  }
}

function sendTo(socket: WebSocket, message: Pick<SocketMessage, "type" | "data">): void {
  if (socket.readyState === socket.OPEN) socket.send(safePayload(message));
}

function callOf({ method = "GET", url = "/", rawHeaders }: IncomingMessage, body: string): IncomingCall {
  const { pathname, searchParams } = new URL(url, "http://mock");
  return { method, path: pathname, query: searchParams, headers: pairsOf(rawHeaders), body };
}

async function readCall(request: IncomingMessage): Promise<IncomingCall> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_REQUEST) throw new Error("That request is too large for the mock.");
    chunks.push(chunk);
  }
  return callOf(request, Buffer.concat(chunks).toString("utf8"));
}

async function forwardCall(call: IncomingCall, target: string): Promise<MockAnswer> {
  const query = call.query.size > 0 ? `?${call.query}` : "";
  const url = `${target.replace(/\/$/, "")}${call.path}${query}`;
  const kept = (headers: readonly HeaderPair[]) => headers.filter(([name]) => !HOP_HEADERS.has(name.toLowerCase()));
  try {
    const { about, body } = await sendRaw(
      { method: call.method, url, headers: kept(call.headers), body: call.body === "" ? null : Buffer.from(call.body) },
      { signal: new AbortController().signal, cookies: new CookieJar() },
    );
    return { status: about.status, headers: kept(about.headers).filter(([name]) => !/^access-control-/i.test(name)), body, source: "forwarded", note: new URL(url).host };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { status: 502, headers: [["Content-Type", "application/json"]], body: Buffer.from(JSON.stringify({ error: `Forwarding to ${target} failed`, reason })), source: "error" };
  }
}

/** This computer's address for other devices on its network. */
export function lanAddress(): string {
  const all = Object.values(networkInterfaces()).flatMap((addresses) => addresses ?? []);
  return all.find(({ family, internal }) => family === "IPv4" && !internal)?.address ?? LOCAL;
}

export function mockUrl({ port, lan }: MockSettings): string {
  return `http://${lan ? lanAddress() : LOCAL}:${port}`;
}

/** The same path and query, answered by the mock. */
export function toMock(url: string, { port }: MockSettings): string {
  const target = new URL(url);
  const scheme = /^wss?:$/.test(target.protocol) ? "ws" : "http";
  return `${scheme}://${LOCAL}:${port}${target.pathname}${target.search}`;
}
