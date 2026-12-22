/**
 * Each agent's own session in a thread. A thread can switch agents between
 * turns; every agent it ran on keeps its session here, so switching back
 * resumes it instead of starting blank, and remembers the last message that
 * session saw — what decides how much of the thread it must be told.
 *
 * `sessions.acp_agent` / `acp_session` still say which one is current.
 */
import type { DatabaseSync } from "node:sqlite";

export interface AgentSessionRow {
  readonly agent: string;
  readonly acpSession: string;
  /** The last message of the thread this session saw; null before its first turn ends. */
  readonly seenId: string | null;
  /** The session's running cost when its last turn ended; null until the agent reports one. */
  readonly costTotal: number | null;
}

export class AgentSessions {
  readonly #db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  get(threadId: string, agent: string): AgentSessionRow | undefined {
    const row = this.#db
      .prepare("SELECT agent, acp_session, seen_id, cost_total FROM agent_sessions WHERE session_id = ? AND agent = ?")
      .get(threadId, agent) as { agent: string; acp_session: string; seen_id: string | null; cost_total: number | null } | undefined;
    return row ? { agent: row.agent, acpSession: row.acp_session, seenId: row.seen_id, costTotal: row.cost_total } : undefined;
  }

  /** The agent's session for the thread. A different session than before has seen nothing and cost nothing yet. */
  save(threadId: string, agent: string, acpSession: string): void {
    this.#db
      .prepare(
        `INSERT INTO agent_sessions (session_id, agent, acp_session, seen_id) VALUES (?, ?, ?, NULL)
         ON CONFLICT (session_id, agent) DO UPDATE SET
           seen_id = CASE WHEN acp_session = excluded.acp_session THEN seen_id ELSE NULL END,
           cost_total = CASE WHEN acp_session = excluded.acp_session THEN cost_total ELSE NULL END,
           acp_session = excluded.acp_session`,
      )
      .run(threadId, agent, acpSession);
  }

  /** The agent's session has seen the thread up to `messageId`. */
  markSeen(threadId: string, agent: string, messageId: string): void {
    this.#db.prepare("UPDATE agent_sessions SET seen_id = ? WHERE session_id = ? AND agent = ?").run(messageId, threadId, agent);
  }

  /** Messages left the thread: whoever had seen it up to one of them has seen it up to `last` now. */
  moveSeen(threadId: string, removed: readonly string[], last: string | null): void {
    const move = this.#db.prepare("UPDATE agent_sessions SET seen_id = ? WHERE session_id = ? AND seen_id = ?");
    for (const id of removed) move.run(last, threadId, id);
  }

  /** The session's running cost, which it carries on from when it is resumed. */
  setCostTotal(threadId: string, agent: string, costUsd: number): void {
    this.#db.prepare("UPDATE agent_sessions SET cost_total = ? WHERE session_id = ? AND agent = ?").run(costUsd, threadId, agent);
  }

  /** Forgets every agent's session for the thread (a rewind, a fresh-session task run): the next turn opens a new one. */
  forgetAll(threadId: string): void {
    this.#db.prepare("DELETE FROM agent_sessions WHERE session_id = ?").run(threadId);
  }
}
