/**
 * Each turn's checkpoint: which git ref holds the thread's folder as it was
 * after the turn, which prompt started it and which files it changed. The
 * snapshot itself is in git (workspace/checkpoints.ts); this is the index
 * the diff panel and "Edit from here" read.
 */
import type { DatabaseSync } from "node:sqlite";

export interface CheckpointFileRow {
  readonly path: string;
  readonly kind: string;
  readonly additions: number;
  readonly deletions: number;
}

export interface CheckpointRow {
  readonly sessionId: string;
  /** Turns finished when it was taken; 0 is the folder before the first turn. */
  readonly turnCount: number;
  readonly ref: string;
  /** The folder it snapshots (the thread's worktree, or the project). */
  readonly cwd: string;
  readonly userMessageId: string | null;
  readonly files: readonly CheckpointFileRow[];
  readonly createdAt: number;
}

interface RawCheckpoint {
  session_id: string;
  turn_count: number;
  ref: string;
  cwd: string;
  user_message_id: string | null;
  files: string;
  created_at: number;
}

function toCheckpoint(row: RawCheckpoint): CheckpointRow {
  return {
    sessionId: row.session_id,
    turnCount: row.turn_count,
    ref: row.ref,
    cwd: row.cwd,
    userMessageId: row.user_message_id,
    files: JSON.parse(row.files) as CheckpointFileRow[],
    createdAt: row.created_at,
  };
}

export class Checkpoints {
  readonly #db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  save(row: CheckpointRow): void {
    this.#db
      .prepare(
        `INSERT INTO checkpoints (session_id, turn_count, ref, cwd, user_message_id, files, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (session_id, turn_count) DO UPDATE SET
           ref = excluded.ref, cwd = excluded.cwd, user_message_id = excluded.user_message_id,
           files = excluded.files, created_at = excluded.created_at`,
      )
      .run(
        row.sessionId,
        row.turnCount,
        row.ref,
        row.cwd,
        row.userMessageId,
        JSON.stringify(row.files),
        row.createdAt,
      );
  }

  /** Oldest first. */
  list(sessionId: string): CheckpointRow[] {
    const rows = this.#db
      .prepare("SELECT * FROM checkpoints WHERE session_id = ? ORDER BY turn_count")
      .all(sessionId) as unknown as RawCheckpoint[];
    return rows.map(toCheckpoint);
  }

  get(sessionId: string, turnCount: number): CheckpointRow | undefined {
    const row = this.#db
      .prepare("SELECT * FROM checkpoints WHERE session_id = ? AND turn_count = ?")
      .get(sessionId, turnCount) as RawCheckpoint | undefined;
    return row ? toCheckpoint(row) : undefined;
  }

  latest(sessionId: string): CheckpointRow | undefined {
    const row = this.#db
      .prepare("SELECT * FROM checkpoints WHERE session_id = ? ORDER BY turn_count DESC LIMIT 1")
      .get(sessionId) as RawCheckpoint | undefined;
    return row ? toCheckpoint(row) : undefined;
  }

  /** Forgets every checkpoint after `turnCount`, and says which they were. */
  dropAfter(sessionId: string, turnCount: number): CheckpointRow[] {
    const dropped = this.list(sessionId).filter((row) => row.turnCount > turnCount);
    this.#db.prepare("DELETE FROM checkpoints WHERE session_id = ? AND turn_count > ?").run(sessionId, turnCount);
    return dropped;
  }
}
