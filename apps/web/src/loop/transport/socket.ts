import { type ConnectionState, type LoopEvent, LoopTransportError } from "./host";

const REQUEST_TIMEOUT_MS = 30_000;
/**
 * Calls that legitimately run for minutes — a compaction summarizes the whole
 * conversation. They report progress as session events and end with the
 * socket if it drops, so a fixed deadline only turned a working compaction
 * into "session.compact: timed out" while the server carried on without it.
 * A database takes as long as the query needs, and the panel has a Stop.
 */
const UNTIMED_METHODS = new Set(["session.compact", "database.run", "database.schema", "database.edit"]);
const RECONNECT_MIN_MS = 500;
const RECONNECT_MAX_MS = 10_000;

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout> | undefined;
};

export class LoopSocket {
  readonly #resolveUrl: () => string;
  #socket: WebSocket | null = null;
  #state: ConnectionState = "closed";
  #nextId = 1;
  #pending = new Map<number, Pending>();
  #listeners = new Set<(event: LoopEvent) => void>();
  #channelListeners = new Map<string, Set<(payload: unknown) => void>>();
  #stateListeners = new Set<(state: ConnectionState) => void>();
  #reconnectDelay = RECONNECT_MIN_MS;
  /** Calls made before the socket opens wait here rather than failing. */
  #openWaiters: Array<() => void> = [];
  /** Set by `close()`: a host the app forgot must not keep redialing. */
  #closed = false;
  readonly #reconnect: boolean;

  /** A resolver rather than a string so the same-origin URL is read when dialing. */
  constructor(resolveUrl: () => string, options: { reconnect?: boolean } = {}) {
    this.#resolveUrl = resolveUrl;
    this.#reconnect = options.reconnect ?? true;
  }

  get state(): ConnectionState {
    return this.#state;
  }

  connect(): void {
    if (this.#closed || this.#state !== "closed") return;
    this.#setState("connecting");
    const socket = new WebSocket(this.#resolveUrl());
    this.#socket = socket;
    socket.onopen = () => {
      this.#reconnectDelay = RECONNECT_MIN_MS;
      this.#setState("open");
      const waiters = this.#openWaiters;
      this.#openWaiters = [];
      for (const wake of waiters) wake();
    };
    socket.onmessage = (event) => this.#receive(String(event.data));
    socket.onclose = () => this.#handleClose();
    socket.onerror = () => socket.close();
  }

  onEvent(listener: (event: LoopEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** A workspace channel (terminal output, git progress) from serve's host. */
  onChannel(channel: string, listener: (payload: unknown) => void): () => void {
    this.connect();
    let listeners = this.#channelListeners.get(channel);
    if (!listeners) {
      listeners = new Set();
      this.#channelListeners.set(channel, listeners);
    }
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  onStateChange(listener: (state: ConnectionState) => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  async call(method: string, params: unknown): Promise<unknown> {
    this.connect();
    if (this.#state === "connecting") await this.#awaitOpen();
    const socket = this.#socket;
    if (!socket || this.#state !== "open") {
      throw new LoopTransportError(method, "not connected to oren");
    }
    const id = this.#nextId++;
    return await new Promise<unknown>((resolve, reject) => {
      const timer = UNTIMED_METHODS.has(method)
        ? undefined
        : setTimeout(() => {
            if (this.#pending.delete(id)) reject(new LoopTransportError(method, "timed out"));
          }, REQUEST_TIMEOUT_MS);
      this.#pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    });
  }

  #awaitOpen(): Promise<void> {
    return new Promise((resolve) => {
      this.#openWaiters.push(resolve);
      setTimeout(resolve, REQUEST_TIMEOUT_MS);
    });
  }

  #setState(state: ConnectionState): void {
    if (this.#state === state) return;
    this.#state = state;
    for (const listener of this.#stateListeners) listener(state);
  }

  #receive(raw: string): void {
    let message: {
      id?: number;
      method?: string;
      params?: unknown;
      result?: unknown;
      error?: { message?: string };
    };
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof message.id === "number") {
      const pending = this.#pending.get(message.id);
      if (!pending) return;
      this.#pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message ?? "oren rpc error"));
      else pending.resolve(message.result);
      return;
    }
    if (message.method === "session.event") {
      const event = message.params as LoopEvent;
      for (const listener of this.#listeners) listener(event);
      return;
    }
    // Host-wide: a session somewhere on this host started or ended a turn,
    // appeared, was renamed or went away — sent to every client, subscribed
    // to that session or not. Delivered through the same listeners as a
    // `session-status` part with no seq (0), so it never moves a resume point.
    if (message.method === "session.status") {
      const status = message.params as { sessionId?: string } | undefined;
      if (typeof status?.sessionId !== "string") return;
      const event: LoopEvent = {
        sessionId: status.sessionId,
        seq: 0,
        part: { type: "session-status", data: status },
      };
      for (const listener of this.#listeners) listener(event);
      return;
    }
    if (message.method === "workspace.event") {
      const { channel, payload } = message.params as { channel: string; payload: unknown };
      for (const listener of this.#channelListeners.get(channel) ?? []) listener(payload);
    }
  }

  /** Hang up for good: no reconnect, and every waiting call fails. */
  close(): void {
    this.#closed = true;
    this.#socket?.close();
  }

  #handleClose(): void {
    this.#socket = null;
    this.#setState("closed");
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("connection to oren closed"));
    }
    this.#pending.clear();
    // A one-use URL (a paired host's ticket) cannot be redialed: the owner
    // learns of the close and connects again with a fresh one.
    if (!this.#reconnect) this.#closed = true;
    if (this.#closed) return;
    const delay = this.#reconnectDelay;
    this.#reconnectDelay = Math.min(delay * 2, RECONNECT_MAX_MS);
    setTimeout(() => this.connect(), delay);
  }
}
