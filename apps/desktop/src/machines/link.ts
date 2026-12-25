/**
 * The connection to one other machine: it dials, notices when the other end
 * goes away, and dials again until told to stop.
 */
import { EventEmitter } from "node:events";

import WebSocket from "ws";

import { endWhenSilent } from "./heartbeat.js";
import { encodeFrame, MACHINES_PROTOCOL, PROTOCOL_HEADER, SOCKET_PATH, type AnswerFrame, type EventFrame } from "./protocol.js";
import type { TailnetRoute } from "./tailnet.js";

/**
 * `refused`: the other machine removed this one, until the two pair again.
 * `outdated`: the two run versions of oren that can't work together, until one
 * is updated. Dialing goes on under both.
 */
export type LinkState = "connecting" | "online" | "offline" | "refused" | "outdated";

/** A machine asleep or off the tailnet never answers at all. */
const HANDSHAKE_MS = 15_000;
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;
/** How long a connection gets to prove it lived through this machine's sleep. */
const WAKE_ANSWER_MS = 5_000;

export interface LinkOptions {
  readonly route: () => TailnetRoute;
  /** Whether the machine that answers there is the one the token is for: another may have taken its name. */
  readonly isRightMachine: () => Promise<boolean>;
  readonly token: string;
  readonly retryMinMs?: number;
  readonly heartbeatMs?: number;
}

interface Waiting {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
}

/** A call the connection dropped under, or that never went out. */
export class LinkDownError extends Error {}

interface LinkEvents {
  readonly state: [LinkState];
  readonly event: [EventFrame];
  /** A dial that didn't connect; the next one is on its way. */
  readonly unreached: [];
}

export class MachineLink extends EventEmitter<LinkEvents> {
  readonly #options: LinkOptions;
  readonly #waiting = new Map<number, Waiting>();
  #socket: WebSocket | null = null;
  #state: LinkState = "offline";
  #nextId = 1;
  #retryMs: number;
  #retry: ReturnType<typeof setTimeout> | undefined;
  /** What the last dial found, shown once it has ended. */
  #ending: "offline" | "refused" | "outdated" = "offline";
  #stopped = true;

  constructor(options: LinkOptions) {
    super();
    this.#options = options;
    this.#retryMs = options.retryMinMs ?? RETRY_MIN_MS;
  }

  get state(): LinkState {
    return this.#state;
  }

  start(): void {
    this.#stopped = false;
    if (this.#socket) return;
    this.#set("connecting");
    this.#dial();
  }

  stop(): void {
    this.#stopped = true;
    clearTimeout(this.#retry);
    this.#socket?.terminate();
    this.#closed();
  }

  /**
   * The person is back at this machine, or it woke from sleep: a connection
   * that died meanwhile is noticed now, and a waiting retry goes at once.
   */
  wake(): void {
    if (this.#stopped) return;
    const socket = this.#socket;
    if (!socket) {
      this.#retryMs = this.#retryMinMs;
      this.#dial();
    } else if (socket.readyState === WebSocket.OPEN) {
      const dead = setTimeout(() => socket.terminate(), WAKE_ANSWER_MS);
      socket.once("pong", () => clearTimeout(dead));
      socket.ping();
    }
  }

  /** The person asked for it: shows that it is trying, and gives up on a dial that may be hanging. */
  reconnect(): void {
    if (this.#stopped || this.#state === "online") return;
    const hanging = this.#socket;
    this.#socket = null;
    hanging?.terminate();
    this.#retryMs = this.#retryMinMs;
    this.#set("connecting");
    this.#dial();
  }

  /** Heartbeats notice a dead connection, so a long call (a clone, a compaction) needs no time limit of its own. */
  call(method: string, params: unknown = {}): Promise<unknown> {
    const socket = this.#socket;
    if (!socket || this.#state !== "online") return Promise.reject(new LinkDownError("not connected"));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      socket.send(encodeFrame({ id, method, params }));
    });
  }

  get #retryMinMs(): number {
    return this.#options.retryMinMs ?? RETRY_MIN_MS;
  }

  #dial(): void {
    clearTimeout(this.#retry);
    this.#ending = "offline";
    let route: TailnetRoute;
    try {
      route = this.#options.route();
    } catch {
      // Not on the tailnet yet: `start` is called again once it is.
      this.#set("offline");
      return;
    }
    // Retries go on under "offline": switching to "connecting" for each would flicker.
    const socket = new WebSocket(`${route.baseUrl.replace(/^http/, "ws")}${SOCKET_PATH}`, {
      headers: { ...route.headers, authorization: `Bearer ${this.#options.token}`, [PROTOCOL_HEADER]: String(MACHINES_PROTOCOL) },
      handshakeTimeout: HANDSHAKE_MS,
    });
    this.#socket = socket;
    socket.on("open", () => this.#opened(socket));
    socket.on("message", (data) => this.#receive(String(data)));
    socket.on("unexpected-response", (_request, response) => {
      if (this.#socket !== socket) return;
      if (response.statusCode === 401) return void this.#turnedAway(socket);
      if (response.statusCode === 426) this.#ending = "outdated";
      socket.terminate();
    });
    socket.on("error", () => undefined);
    socket.on("close", () => {
      if (this.#socket === socket) this.#closed();
    });
  }

  #opened(socket: WebSocket): void {
    this.#retryMs = this.#retryMinMs;
    endWhenSilent(socket, this.#options.heartbeatMs);
    this.#set("online");
  }

  /** Only the machine itself can say that this one was removed. */
  async #turnedAway(socket: WebSocket): Promise<void> {
    const refused = await this.#options.isRightMachine().catch(() => false);
    if (refused && this.#socket === socket) this.#ending = "refused";
    socket.terminate();
  }

  #closed(): void {
    const wasOnline = this.#state === "online";
    this.#socket = null;
    for (const { reject } of this.#waiting.values()) reject(new LinkDownError("the connection was lost"));
    this.#waiting.clear();
    this.#set(this.#stopped ? "offline" : this.#ending);
    if (this.#stopped) return;
    this.#retry = setTimeout(() => this.#dial(), this.#retryMs);
    this.#retryMs = Math.min(this.#retryMs * 2, RETRY_MAX_MS);
    if (!wasOnline) this.emit("unreached");
  }

  #receive(text: string): void {
    const frame = JSON.parse(text) as AnswerFrame | EventFrame;
    if ("event" in frame) {
      this.emit("event", frame);
      return;
    }
    const waiting = this.#waiting.get(frame.id);
    this.#waiting.delete(frame.id);
    if ("error" in frame) waiting?.reject(new Error(frame.error));
    else waiting?.resolve(frame.result);
  }

  #set(state: LinkState): void {
    if (this.#state === state) return;
    this.#state = state;
    this.emit("state", state);
  }
}
