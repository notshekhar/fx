/**
 * What each turn cost, per agent and model.
 *
 * Agents report usage in different ways — some with a dollar cost, some with
 * token counts only — so a turn records whatever it was told and `cost_usd`
 * stays null when the agent gave no price, rather than fx inventing one.
 */
import type { DatabaseSync } from "node:sqlite";

export interface TurnUsage {
  readonly sessionId: string;
  readonly agent: string;
  readonly model: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens: number;
  readonly costUsd: number | null;
}

export interface UsageTotal {
  readonly agent: string;
  readonly model: string | null;
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens: number;
  /** Sum of the turns that reported a cost; null when none did. */
  readonly costUsd: number | null;
}

export class Usage {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  record(turn: TurnUsage): void {
    this.#db
      .prepare(
        `INSERT INTO usage (session_id, agent, model, input_tokens, output_tokens, cached_tokens, cost_usd, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        turn.sessionId,
        turn.agent,
        turn.model,
        turn.inputTokens,
        turn.outputTokens,
        turn.cachedTokens,
        turn.costUsd,
        this.#now(),
      );
  }

  /** Totals per agent and model since `since` (ms), biggest spend first. */
  totals(since = 0): UsageTotal[] {
    return this.#db
      .prepare(
        `SELECT agent, model, COUNT(*) AS turns,
                SUM(input_tokens) AS inputTokens, SUM(output_tokens) AS outputTokens,
                SUM(cached_tokens) AS cachedTokens, SUM(cost_usd) AS costUsd
         FROM usage WHERE at >= ? GROUP BY agent, model ORDER BY costUsd DESC, turns DESC`,
      )
      .all(since) as unknown as UsageTotal[];
  }
}
