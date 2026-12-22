/**
 * oren's webhook listener: a plain HTTP server on 127.0.0.1 only, at the port
 * set in Settings → Scheduled tasks, off until switched on.
 *
 * Loopback only on purpose: oren has no tunnel like t3code's T3 Connect, so
 * reaching it from outside this machine means putting your own forwarder in
 * front of it — a choice made knowingly, not by flipping a switch. Every URL
 * carries a random token, a task can also require an HMAC signature, and a
 * body over 1 MiB is refused before it is read in full.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import type { IncomingWebhook, WebhookAnswer } from "./webhookTrigger.js";

/** t3code's cap on a webhook body. */
export const WEBHOOK_MAX_BODY_BYTES = 1024 * 1024;
export const WEBHOOK_HOST = "127.0.0.1";
const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "PATCH"]);

export type WebhookHandler = (request: IncomingWebhook) => WebhookAnswer | Promise<WebhookAnswer>;

export interface WebhookServerStatus {
  readonly running: boolean;
  readonly port: number | null;
  /** Why it isn't running, such as the port being taken. */
  readonly error: string | null;
}

export class WebhookServer {
  readonly #handle: WebhookHandler;
  #server: Server | null = null;
  #status: WebhookServerStatus = { running: false, port: null, error: null };

  constructor(handle: WebhookHandler) {
    this.#handle = handle;
  }

  get status(): WebhookServerStatus {
    return this.#status;
  }

  /** Listens on `port` (restarting if it was on another); resolves once listening or failed. */
  async listen(port: number): Promise<WebhookServerStatus> {
    if (this.#server && this.#status.port === port && this.#status.running) return this.#status;
    await this.close();
    const server = createServer((request, response) => void this.#serve(request, response));
    this.#status = await new Promise<WebhookServerStatus>((resolve) => {
      server.once("error", (error) => resolve({ running: false, port, error: error.message }));
      server.listen(port, WEBHOOK_HOST, () => resolve({ running: true, port, error: null }));
    });
    this.#server = this.#status.running ? server : null;
    return this.#status;
  }

  async close(): Promise<void> {
    const server = this.#server;
    this.#server = null;
    this.#status = { running: false, port: null, error: null };
    if (!server) return;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }

  async #serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const method = request.method ?? "GET";
    if (!ALLOWED_METHODS.has(method))
      return reply(response, { status: 405, body: { error: "method_not_allowed" } }, { allow: "GET, POST, PUT, PATCH" });
    const declared = Number(request.headers["content-length"] ?? "0");
    if (!Number.isFinite(declared) || declared > WEBHOOK_MAX_BODY_BYTES) return reply(response, { status: 413, body: { error: "body_too_large" } });
    const body = await readBody(request);
    if (!body) return reply(response, { status: 413, body: { error: "body_too_large" } });
    const url = new URL(request.url ?? "/", `http://${WEBHOOK_HOST}`);
    try {
      reply(response, await this.#handle({ method, path: url.pathname, query: url.search.replace(/^\?/, ""), headers: headersOf(request), body }));
    } catch {
      reply(response, { status: 500, body: { error: "internal_error" } });
    }
  }
}

/** The body, or null when it runs past the cap (chunked requests carry no length). */
function readBody(request: IncomingMessage): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > WEBHOOK_MAX_BODY_BYTES) {
        resolve(null);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    request.on("error", () => resolve(null));
  });
}

/** Lower-cased, cookies dropped: webhook senders don't use them, so a task never reads one. */
function headersOf(request: IncomingMessage): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers)) {
    if (typeof value === "string" && name.toLowerCase() !== "cookie") headers[name.toLowerCase()] = value;
  }
  return headers;
}

function reply(response: ServerResponse, answer: WebhookAnswer, headers: Record<string, string> = {}): void {
  if (response.headersSent) return;
  response.writeHead(answer.status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(answer.body));
}
