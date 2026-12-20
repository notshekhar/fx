/**
 * Turns that never ended, kept so they can be continued (core/turnRecovery.ts).
 *
 * A row is written when a turn starts and removed when it ends. One still
 * here at launch was cut off by a quit, crash or update (`running`). A turn
 * a usage limit stopped stays as `limit`, with the time the limit resets and
 * whether to resume it then. A new turn in the thread replaces the row.
 */
import type { DatabaseSync } from "node:sqlite";

export type InterruptReason = "running" | "limit";

export interface InterruptedTurn {
  readonly sessionId: string;
  readonly reason: InterruptReason;
  /** `<agent>/<model>` the turn ran on. */
  readonly model: string;
  readonly startedAt: number;
  /** Restarts in a row that resumed this turn without it ending. */
  readonly recoveries: number;
  /** When the usage limit resets (epoch ms); null when the agent didn't say. */
  readonly resetAt: number | null;
  /** Resume the turn on its own once the limit resets. */
  readonly autoResume: boolean;
  /** What the agent said when it stopped. */
  readonly message: string | null;
}

export interface UsageLimitStop {
  readonly resetAt: number | null;
  readonly message: string;
}

interface RawTurn {
  session_id: string;
  reason: string;
  model: string;
  started_at: number;
  recoveries: number;
  reset_at: number | null;
  auto_resume: number;
  message: string | null;
}

function toTurn(row: RawTurn): InterruptedTurn {
  return {
    sessionId: row.session_id,
    reason: row.reason === "limit" ? "limit" : "running",
    model: row.model,
    startedAt: row.started_at,
    recoveries: row.recoveries,
    resetAt: row.reset_at,
    autoResume: row.auto_resume === 1,
    message: row.message,
  };
}

export class InterruptedTurns {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  get(sessionId: string): InterruptedTurn | null {
    const row = this.#db.prepare("SELECT * FROM interrupted_turns WHERE session_id = ?").get(sessionId) as RawTurn | undefined;
    return row ? toTurn(row) : null;
  }

  all(): InterruptedTurn[] {
    return (this.#db.prepare("SELECT * FROM interrupted_turns ORDER BY started_at").all() as unknown as RawTurn[]).map(toTurn);
  }

  /** A turn started: until it ends, a restart continues it. */
  started(sessionId: string, model: string, recoveries: number): void {
    this.#db
      .prepare(
        `INSERT INTO interrupted_turns (session_id, reason, model, started_at, recoveries) VALUES (?, 'running', ?, ?, ?)
         ON CONFLICT (session_id) DO UPDATE SET reason = 'running', model = excluded.model, started_at = excluded.started_at,
           recoveries = excluded.recoveries, reset_at = NULL, auto_resume = 0, message = NULL`,
      )
      .run(sessionId, model, this.#now(), recoveries);
  }

  /** The turn stopped at a usage limit: kept until it is resumed, or another turn runs. */
  limited(sessionId: string, stop: UsageLimitStop): void {
    this.#db
      .prepare("UPDATE interrupted_turns SET reason = 'limit', reset_at = ?, message = ?, recoveries = 0 WHERE session_id = ?")
      .run(stop.resetAt, stop.message, sessionId);
  }

  setAutoResume(sessionId: string, autoResume: boolean): void {
    this.#db.prepare("UPDATE interrupted_turns SET auto_resume = ? WHERE session_id = ?").run(autoResume ? 1 : 0, sessionId);
  }

  clear(sessionId: string): void {
    this.#db.prepare("DELETE FROM interrupted_turns WHERE session_id = ?").run(sessionId);
  }

  /** Forgets every turn still running: a plain quit, which isn't continued. */
  clearRunning(): void {
    this.#db.prepare("DELETE FROM interrupted_turns WHERE reason = 'running'").run();
  }
}
