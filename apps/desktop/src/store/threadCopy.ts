/**
 * A thread's rows, to keep a copy of it on another machine.
 *
 * Rows travel as the database holds them, times included: `since` asks for
 * the messages the working machine changed after the newest one the copy has,
 * by that machine's clock alone. A copy left with more messages than the
 * thread has missed a rewind, and is made whole by asking without `since`.
 * Only columns both ends know are written, so
 * two oren versions a schema apart can still copy.
 */
import { createHash } from "node:crypto";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";

export type Row = Record<string, SQLInputValue>;

export interface ThreadCopy {
  readonly session: Row;
  /** The messages that changed. */
  readonly messages: readonly Row[];
  /** How many the thread has. */
  readonly messageCount: number;
  /** The thread's every message is here, so any other the copy has was rewound away. */
  readonly whole: boolean;
}

export function readThread(db: DatabaseSync, sessionId: string, since?: number): ThreadCopy | null {
  const session = db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId) as Row | undefined;
  if (!session) return null;
  // `>=`: two saves can share a millisecond, and writing a row again is harmless.
  const messages = db.prepare("SELECT * FROM messages WHERE session_id = ? AND updated_at >= ? ORDER BY ord").all(sessionId, since ?? 0) as Row[];
  return { session, messages, messageCount: countMessages(db, sessionId), whole: since === undefined };
}

function countMessages(db: DatabaseSync, sessionId: string): number {
  return (db.prepare("SELECT COUNT(*) AS count FROM messages WHERE session_id = ?").get(sessionId) as { count: number }).count;
}

/**
 * Gives threads' fingerprints, each of the thread's row: a rename or a pin
 * changes it, though neither moves `updated_at`. One reader serves many
 * threads, as every one is asked about at each reconnect.
 */
export function threadVersions(db: DatabaseSync): (sessionId: string) => string | undefined {
  const find = db.prepare("SELECT * FROM sessions WHERE id = ?");
  return (sessionId) => {
    const row = find.get(sessionId) as Row | undefined;
    return row && createHash("sha1").update(JSON.stringify(row)).digest("hex");
  };
}

/** When the copy's newest message changed; 0 when there is no copy yet. */
export function copiedUpTo(db: DatabaseSync, sessionId: string): number {
  const row = db.prepare("SELECT MAX(updated_at) AS at FROM messages WHERE session_id = ?").get(sessionId) as { at: number | null };
  return row.at ?? 0;
}

/** Returns whether the copy now matches; if not, it has to be fetched whole. A thread that moved here brings its artifacts. */
export function writeThread(db: DatabaseSync, copy: ThreadCopy, artifacts: readonly Row[] = []): boolean {
  const sessionId = String(copy.session["id"]);
  db.exec("BEGIN");
  try {
    upsert(db, "sessions", ["id"], [copy.session]);
    if (copy.whole) db.prepare("DELETE FROM messages WHERE session_id = ?").run(sessionId);
    upsert(db, "messages", ["session_id", "id"], copy.messages);
    upsert(db, "artifacts", ["id"], artifacts);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return countMessages(db, sessionId) === copy.messageCount;
}

function upsert(db: DatabaseSync, table: "sessions" | "messages" | "artifacts", key: readonly string[], rows: readonly Row[]): void {
  const [first] = rows;
  if (!first) return;
  const known = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(({ name }) => name);
  // Only names this table really has reach the statement: the row came from another machine.
  const columns = known.filter((name) => name in first);
  const updates = columns.filter((name) => !key.includes(name)).map((name) => `${name} = excluded.${name}`);
  const statement = db.prepare(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})
     ON CONFLICT (${key.join(", ")}) DO UPDATE SET ${updates.join(", ")}`,
  );
  for (const row of rows) statement.run(...columns.map((name) => row[name]!));
}
