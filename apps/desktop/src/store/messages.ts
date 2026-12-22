/**
 * What was said in a thread, kept the way loop keeps it: loop's transcript,
 * one row per message — a user prompt, or one whole assistant turn with its
 * parts in the order they were written.
 *
 * Each row carries the transcript `format` it was written in. The shape of a
 * turn will change as oren's chat changes; a stored turn keeps its format so
 * the renderer can pick the renderer that understands it, instead of every
 * old thread breaking the day the shape moves on.
 */
import type { DatabaseSync } from "node:sqlite";

export interface StoredMessage<T = unknown> {
  readonly id: string;
  readonly role: string;
  readonly format: number;
  readonly body: T;
}

export class Messages {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  /**
   * Writes a message, or rewrites it in place: an assistant turn is saved
   * again as it grows, and keeps the position it was first saved at.
   */
  save(sessionId: string, message: StoredMessage): void {
    const at = this.#now();
    this.#db
      .prepare(
        `INSERT INTO messages (session_id, id, ord, role, format, body, created_at, updated_at)
         VALUES (?, ?, (SELECT COALESCE(MAX(ord), 0) + 1 FROM messages WHERE session_id = ?), ?, ?, ?, ?, ?)
         ON CONFLICT (session_id, id) DO UPDATE SET
           role = excluded.role, format = excluded.format, body = excluded.body, updated_at = excluded.updated_at`,
      )
      .run(sessionId, message.id, sessionId, message.role, message.format, JSON.stringify(message.body), at, at);
  }

  /** The thread in order. */
  list<T = unknown>(sessionId: string): StoredMessage<T>[] {
    const rows = this.#db
      .prepare("SELECT id, role, format, body FROM messages WHERE session_id = ? ORDER BY ord")
      .all(sessionId) as unknown as { id: string; role: string; format: number; body: string }[];
    return rows.map((row) => ({ id: row.id, role: row.role, format: row.format, body: JSON.parse(row.body) as T }));
  }

  /** Deletes these messages of the thread: a rewind dropping what came after a prompt. */
  delete(sessionId: string, ids: readonly string[]): void {
    const remove = this.#db.prepare("DELETE FROM messages WHERE session_id = ? AND id = ?");
    for (const id of ids) remove.run(sessionId, id);
  }
}
