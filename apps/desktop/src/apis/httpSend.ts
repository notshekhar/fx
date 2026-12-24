/**
 * Sends one HTTP request exactly as it was written.
 *
 * Node's own client rather than `fetch`, which refuses headers it owns, a
 * body on GET, and self-chosen casing: an API client must send all of them.
 */
import { request as httpRequest, STATUS_CODES, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate, createZstdDecompress } from "node:zlib";

import type { ApiResponse, HeaderPair, StreamEvent } from "@oren/api-client";

import type { CookieJar } from "./cookies.js";
import { EventStreamParser } from "./eventStream.js";
import { fromWire, textOfBody, toWire } from "./textEncoding.js";

const TIMEOUT_MS = 60_000;
/** An event stream is quiet between events. */
const STREAM_TIMEOUT_MS = 3_600_000;
const MAX_REDIRECTS = 20;
/** More than this is not read: the panel can't show it, and memory is finite. */
const MAX_BODY = 64 * 1024 * 1024;
/** How much of a body goes to the panel. */
const MAX_SHOWN = 5 * 1024 * 1024;
const USER_AGENT = "oren";

export interface PreparedRequest {
  readonly method: string;
  readonly url: string;
  readonly headers: readonly HeaderPair[];
  readonly body: Buffer | null;
  readonly timeoutMs?: number;
}

export interface SendOptions {
  readonly signal: AbortSignal;
  readonly cookies: CookieJar;
  /** Events of a `text/event-stream`, as they arrive; none at first, to say it is open. */
  readonly onEvents?: (events: readonly StreamEvent[]) => void;
}

export function headerOf(headers: readonly HeaderPair[], name: string): string | undefined {
  return headers.find(([key]) => key.toLowerCase() === name)?.[1];
}

export function reasonFor(status: number): string {
  return STATUS_CODES[status] ?? "";
}

/** An answer and its whole body, before that is made fit to show. */
export interface RawAnswer {
  readonly about: Omit<ApiResponse, "text" | "base64" | "cut">;
  readonly body: Buffer;
}

export async function sendHttp(prepared: PreparedRequest, options: SendOptions): Promise<ApiResponse> {
  const { about, body } = await sendRaw(prepared, options);
  return { ...about, ...shownBody(body, about.contentType) };
}

export async function sendRaw(prepared: PreparedRequest, options: SendOptions): Promise<RawAnswer> {
  const started = performance.now();
  let request = prepared;
  for (let hop = 0; ; hop += 1) {
    const url = new URL(request.url);
    const message = await exchange(request, url, options);
    options.cookies.store(url, message.headers["set-cookie"] ?? []);
    const next = redirectOf(request, url, message);
    if (!next) return readResponse(message, url, started, options);
    message.resume();
    if (hop === MAX_REDIRECTS) throw new Error(`Stopped after ${MAX_REDIRECTS} redirects.`);
    request = next;
  }
}

function exchange({ method, headers, body, timeoutMs }: PreparedRequest, url: URL, { signal, cookies }: SendOptions): Promise<IncomingMessage> {
  const send = url.protocol === "https:" ? httpsRequest : url.protocol === "http:" ? httpRequest : null;
  if (!send) throw new Error(`${url.protocol}// can't be sent as HTTP.`);
  let timeout = timeoutMs ?? (isEventStream(headerOf(headers, "accept")) ? STREAM_TIMEOUT_MS : TIMEOUT_MS);
  return new Promise((resolve, reject) => {
    const outgoing = send(url, { method, headers: wireHeaders(headers, body, method, cookies.headerFor(url)), signal, timeout }, (message) => {
      if (timeoutMs === undefined && isEventStream(message.headers["content-type"])) outgoing.setTimeout((timeout = STREAM_TIMEOUT_MS));
      outgoing.on("timeout", () => message.destroy(quiet(timeout)));
      resolve(message);
    });
    outgoing.on("timeout", () => outgoing.destroy(quiet(timeout)));
    outgoing.on("error", (error: NodeJS.ErrnoException) => reject(readable(error, url)));
    outgoing.end(body ?? undefined);
  });
}

const isEventStream = (type: string | undefined) => type?.toLowerCase().includes("text/event-stream") ?? false;

const quiet = (timeout: number) => new Error(`No answer after ${Math.round(timeout / 1000)} s.`);

/** The headers written plus the ones every request needs. */
function wireHeaders(headers: readonly HeaderPair[], body: Buffer | null, method: string, cookie: string | null): Record<string, string> {
  const defaults: HeaderPair[] = [["User-Agent", USER_AGENT], ["Accept", "*/*"], ["Accept-Encoding", "gzip, deflate, br"]];
  if (cookie) defaults.push(["Cookie", cookie]);
  if (body || !["GET", "HEAD", "OPTIONS"].includes(method)) defaults.push(["Content-Length", String(body?.length ?? 0)]);
  const missing = defaults.filter(([name]) => headerOf(headers, name.toLowerCase()) === undefined);
  return Object.fromEntries([...missing, ...headers].map(([name, value]) => [name, toWire(value)]));
}

function readable(error: NodeJS.ErrnoException, url: URL): Error {
  if (error.name === "AbortError") return new Error("Cancelled");
  if (error.code === "ENOTFOUND") return new Error(`There is no host called ${url.hostname}.`);
  if (error.code === "ECONNREFUSED") return new Error(`Nothing is listening at ${url.host}.`);
  return new Error(error.message || error.code || "The connection failed.");
}

function redirectOf(request: PreparedRequest, from: URL, { statusCode = 0, headers }: IncomingMessage): PreparedRequest | null {
  if (![301, 302, 303, 307, 308].includes(statusCode) || !headers.location) return null;
  const to = new URL(fromWire(headers.location), from);
  const becomesGet = statusCode === 303 ? request.method !== "HEAD" : statusCode < 303 && request.method === "POST";
  const dropped = [
    "host",
    // A token for one site must not reach another.
    ...(to.origin === from.origin ? [] : ["authorization", "cookie"]),
    ...(becomesGet ? ["content-type", "content-length"] : []),
  ];
  return {
    ...request,
    url: to.href,
    headers: request.headers.filter(([name]) => !dropped.includes(name.toLowerCase())),
    ...(becomesGet ? { method: "GET", body: null } : {}),
  };
}

function decoded(message: IncomingMessage): Readable {
  const decoders = { gzip: createGunzip, "x-gzip": createGunzip, deflate: createInflate, br: createBrotliDecompress, zstd: createZstdDecompress };
  const decoder = decoders[(message.headers["content-encoding"] ?? "").toLowerCase() as keyof typeof decoders];
  if (!decoder || message.statusCode === 204 || message.statusCode === 304) return message;
  const stream = decoder();
  message.on("error", (error) => stream.destroy(error));
  return message.pipe(stream);
}

async function readResponse(message: IncomingMessage, url: URL, started: number, { signal, onEvents }: SendOptions): Promise<RawAnswer> {
  const headers = pairsOf(message.rawHeaders);
  const contentType = headerOf(headers, "content-type") ?? "";
  const events = isEventStream(contentType) ? new EventStreamParser() : null;
  if (events) onEvents?.([]);
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of decoded(message) as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size <= MAX_BODY) chunks.push(chunk);
      else if (!events) message.destroy(new Error(`The body is larger than ${MAX_BODY / 1024 / 1024} MB.`));
      if (events) report(events.feed(chunk), onEvents);
    }
  } catch (error) {
    // Stopping is how an event stream usually ends, so what came stays.
    if (!(events && signal.aborted)) throw signal.aborted ? new Error("Cancelled") : error;
  }
  if (events) report(events.finish(), onEvents);
  const status = message.statusCode ?? 0;
  const statusText = message.statusMessage || reasonFor(status);
  const durationMs = Math.round(performance.now() - started);
  return { about: { status, statusText, headers, contentType, size, durationMs, url: url.href }, body: Buffer.concat(chunks) };
}

function report(events: readonly StreamEvent[], onEvents: SendOptions["onEvents"]): void {
  if (events.length > 0) onEvents?.(events);
}

/** Headers as Node lists them, in the order and casing they came. */
export function pairsOf(raw: readonly string[]): HeaderPair[] {
  return Array.from({ length: raw.length / 2 }, (_, index) => [raw[index * 2]!, fromWire(raw[index * 2 + 1]!)]);
}

function shownBody(body: Buffer, contentType: string): Pick<ApiResponse, "text" | "base64" | "cut"> {
  const cut = body.length > MAX_SHOWN;
  const text = textOfBody(body, contentType);
  if (text !== null) return { text: cut ? text.slice(0, MAX_SHOWN) : text, base64: null, cut };
  // Half an image can't be drawn.
  return { text: null, base64: cut ? null : body.toString("base64"), cut };
}
