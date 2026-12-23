/**
 * The database panel's open connections: one per query tab, and one shared by
 * the explorer and the table tabs. Work on a connection runs one piece at a
 * time, so a transaction is never mixed with somebody else's statement.
 */
import type { DatabaseConnections } from "../store/index.js";
import type { DatabaseDrivers } from "./drivers.js";
import type { DatabaseSession } from "./session.js";
import type { DatabaseType } from "./types.js";

/** A tab left alone gives its connection back; the next statement opens another. */
const IDLE_MS = 30 * 60_000;

interface Held {
  readonly connectionId: string;
  readonly session: Promise<DatabaseSession>;
  /** Settles when everything asked of the connection so far is done. */
  tail: Promise<unknown>;
  idle: ReturnType<typeof setTimeout> | undefined;
}

export class DatabaseSessions {
  readonly #connections: DatabaseConnections;
  readonly #openers: DatabaseDrivers["open"];
  readonly #idleMs: number;
  readonly #held = new Map<string, Held>();

  constructor(connections: DatabaseConnections, openers: DatabaseDrivers["open"], idleMs = IDLE_MS) {
    this.#connections = connections;
    this.#openers = openers;
    this.#idleMs = idleMs;
  }

  /** Does `work` on the session's connection, opening it when it isn't, after what was asked before. */
  async use<T>(sessionId: string, connectionId: string, work: (session: DatabaseSession, type: DatabaseType) => Promise<T>): Promise<T> {
    const connection = this.#connections.get(connectionId);
    if (!connection) throw new Error("This database connection was removed.");
    const held = await this.#hold(sessionId, connectionId);
    clearTimeout(held.idle);
    const result = held.tail.then(async () => work(await held.session, connection.type));
    held.tail = result.catch(() => undefined);
    try {
      return await result;
    } finally {
      this.#closeWhenIdle(sessionId, held);
    }
  }

  async #hold(sessionId: string, connectionId: string): Promise<Held> {
    const existing = this.#held.get(sessionId);
    if (existing && existing.connectionId === connectionId) {
      const session = await existing.session.catch(() => null);
      if (session && !session.closed) return existing;
      // Someone else waiting here may have opened the next one already.
      if (this.#held.get(sessionId) !== existing) return this.#hold(sessionId, connectionId);
    }
    if (existing) this.close(sessionId);
    const config = this.#connections.get(connectionId)!;
    const held: Held = { connectionId, session: this.#openers[config.type](config), tail: Promise.resolve(), idle: undefined };
    held.session.catch(() => undefined);
    this.#held.set(sessionId, held);
    return held;
  }

  #closeWhenIdle(sessionId: string, held: Held): void {
    clearTimeout(held.idle);
    held.idle = setTimeout(() => void this.#closeUnlessInTransaction(sessionId, held), this.#idleMs);
    held.idle.unref?.();
  }

  /** Uncommitted work is the person's to end, however long they take. */
  async #closeUnlessInTransaction(sessionId: string, held: Held): Promise<void> {
    const state = await held.session.then((session) => session.transaction()).catch(() => "none");
    if (state === "none" && this.#held.get(sessionId) === held) this.close(sessionId);
  }

  /** Stops what the session is running, if it is open. */
  async cancel(sessionId: string): Promise<void> {
    const session = await this.#held.get(sessionId)?.session.catch(() => null);
    await session?.cancel();
  }

  /** Closes the connection; the database rolls back what wasn't committed. */
  close(sessionId: string): void {
    const held = this.#held.get(sessionId);
    if (!held) return;
    this.#held.delete(sessionId);
    clearTimeout(held.idle);
    held.session.then((session) => session.close()).catch(() => undefined);
  }

  /** The login changed or was removed: nothing stays open on the old one. */
  closeConnection(connectionId: string): void {
    for (const [sessionId, held] of this.#held) if (held.connectionId === connectionId) this.close(sessionId);
  }

  closeAll(): void {
    for (const sessionId of [...this.#held.keys()]) this.close(sessionId);
  }
}
