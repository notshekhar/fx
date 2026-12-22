/**
 * A thread's goal (`/goal <criteria>`): what oren keeps the agent working
 * toward across turns, and how far it has got (core/goals.ts). One per
 * thread; a new goal replaces the last.
 */
import type { DatabaseSync } from "node:sqlite";

/**
 * - active: oren continues the agent after every turn.
 * - paused: the person stopped a turn, or paused it; `/goal resume` goes on.
 * - complete / blocked: the agent said so (oren's `goal_update` tool).
 * - limited: it ran out of turns without being met.
 */
export type GoalStatus = "active" | "paused" | "complete" | "blocked" | "limited";

const STATUSES: ReadonlySet<string> = new Set<GoalStatus>(["active", "paused", "complete", "blocked", "limited"]);

export interface GoalRow {
  readonly sessionId: string;
  readonly objective: string;
  readonly status: GoalStatus;
  /** Turns run toward it so far. */
  readonly turns: number;
  /** The agent's last word on it: the evidence it is met, or what blocks it. */
  readonly note: string | null;
  readonly updatedAt: number;
}

export interface GoalChange {
  readonly status?: GoalStatus;
  readonly turns?: number;
  readonly note?: string | null;
}

interface RawGoal {
  session_id: string;
  objective: string;
  status: string;
  turns: number;
  note: string | null;
  updated_at: number;
}

function toGoal(row: RawGoal): GoalRow {
  return {
    sessionId: row.session_id,
    objective: row.objective,
    status: STATUSES.has(row.status) ? (row.status as GoalStatus) : "paused",
    turns: row.turns,
    note: row.note,
    updatedAt: row.updated_at,
  };
}

export class Goals {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  get(sessionId: string): GoalRow | null {
    const row = this.#db.prepare("SELECT * FROM goals WHERE session_id = ?").get(sessionId) as RawGoal | undefined;
    return row ? toGoal(row) : null;
  }

  /** A new goal, active and not yet worked on. */
  set(sessionId: string, objective: string): GoalRow {
    this.#db
      .prepare(
        `INSERT INTO goals (session_id, objective, status, turns, note, updated_at) VALUES (?, ?, 'active', 0, NULL, ?)
         ON CONFLICT (session_id) DO UPDATE SET objective = excluded.objective, status = 'active', turns = 0, note = NULL,
           updated_at = excluded.updated_at`,
      )
      .run(sessionId, objective, this.#now());
    return this.get(sessionId)!;
  }

  update(sessionId: string, change: GoalChange): GoalRow | null {
    const current = this.get(sessionId);
    if (!current) return null;
    this.#db
      .prepare("UPDATE goals SET status = ?, turns = ?, note = ?, updated_at = ? WHERE session_id = ?")
      .run(
        change.status ?? current.status,
        change.turns ?? current.turns,
        change.note === undefined ? current.note : change.note,
        this.#now(),
        sessionId,
      );
    return this.get(sessionId);
  }

  clear(sessionId: string): void {
    this.#db.prepare("DELETE FROM goals WHERE session_id = ?").run(sessionId);
  }
}
