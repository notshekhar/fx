/**
 * What each turn cost, per agent and model.
 *
 * Agents report usage in different ways — some with a dollar cost, some with
 * token counts only — so a turn records whatever it was told and `cost_usd`
 * stays null when the agent gave no price, rather than oren inventing one.
 *
 * Every total but a single thread's reads `usage_daily` — one row per local
 * day, agent and model, kept by a trigger as turns are written (migration 5)
 * — so Usage costs about the same with a thousand turns or a million.
 */
import type { DatabaseSync } from "node:sqlite";

/** A local day as `YYYY-MM-DD` — the same day SQLite's 'localtime' gives. */
export function localDay(date: Date): string {
  return date.toLocaleDateString("sv");
}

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

/** One agent's share of the lifetime total. */
export interface AgentSpend {
  readonly agent: string;
  /** Null when none of its turns reported a price. */
  readonly usd: number | null;
  readonly tokens: number;
  readonly turns: number;
}

/** Spend over the usual windows, by local day; every figure counts priced turns only. */
export interface CostStats {
  readonly todayUsd: number;
  readonly last7Usd: number;
  readonly monthUsd: number;
  readonly lifetimeUsd: number;
  readonly lifetimeTokens: number;
  readonly lifetimeTurns: number;
  /** Biggest spender first. */
  readonly byAgent: readonly AgentSpend[];
}

interface DayRow {
  readonly day: string;
  readonly agent: string;
  readonly usd: number | null;
  readonly tokens: number;
  readonly turns: number;
}

export interface SessionUsage {
  readonly turns: number;
  /** How many of the turns reported a price. */
  readonly pricedTurns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens: number;
  /** Null when no turn reported a price. */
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

  /** One thread's spend: every turn's cost and tokens added up. */
  forSession(sessionId: string): SessionUsage {
    const row = this.#db
      .prepare(
        `SELECT COUNT(*) AS turns, COUNT(cost_usd) AS pricedTurns, COALESCE(SUM(input_tokens), 0) AS inputTokens,
                COALESCE(SUM(output_tokens), 0) AS outputTokens, COALESCE(SUM(cached_tokens), 0) AS cachedTokens,
                SUM(cost_usd) AS costUsd
         FROM usage WHERE session_id = ?`,
      )
      .get(sessionId) as unknown as SessionUsage;
    return row;
  }

  /**
   * Totals per agent and model since `since` (ms), biggest spend first. The
   * window starts at the beginning of the local day `since` falls in.
   */
  totals(since = 0): UsageTotal[] {
    return this.#db
      .prepare(
        `SELECT agent, NULLIF(model, '') AS model, SUM(turns) AS turns,
                SUM(input_tokens) AS inputTokens, SUM(output_tokens) AS outputTokens,
                SUM(cached_tokens) AS cachedTokens, SUM(cost_usd) AS costUsd
         FROM usage_daily WHERE day >= ? GROUP BY agent, model ORDER BY costUsd DESC, turns DESC`,
      )
      .all(since > 0 ? localDay(new Date(since)) : "") as unknown as UsageTotal[];
  }

  /** Tokens (in + out) per local day, for the activity heatmap; days with none are left out. */
  dailyTokens(): Map<string, number> {
    const days = new Map<string, number>();
    for (const row of this.#byDay()) days.set(row.day, (days.get(row.day) ?? 0) + row.tokens);
    for (const [day, tokens] of days) if (tokens <= 0) days.delete(day);
    return days;
  }

  /** Today / last 7 days / this month / lifetime, by the local calendar of `now`. */
  costStats(): CostStats {
    const now = new Date(this.#now());
    const today = localDay(now);
    const weekStart = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
    const monthStart = `${today.slice(0, 7)}-01`;
    const stats = { todayUsd: 0, last7Usd: 0, monthUsd: 0, lifetimeUsd: 0, lifetimeTokens: 0, lifetimeTurns: 0 };
    const agents = new Map<string, { usd: number | null; tokens: number; turns: number }>();
    for (const row of this.#byDay()) {
      const usd = row.usd ?? 0;
      if (row.day === today) stats.todayUsd += usd;
      if (row.day >= weekStart && row.day <= today) stats.last7Usd += usd;
      if (row.day >= monthStart && row.day <= today) stats.monthUsd += usd;
      stats.lifetimeUsd += usd;
      stats.lifetimeTokens += row.tokens;
      stats.lifetimeTurns += row.turns;
      const agent = agents.get(row.agent) ?? { usd: null, tokens: 0, turns: 0 };
      agents.set(row.agent, {
        usd: row.usd === null ? agent.usd : (agent.usd ?? 0) + row.usd,
        tokens: agent.tokens + row.tokens,
        turns: agent.turns + row.turns,
      });
    }
    const byAgent = [...agents]
      .map(([agent, spend]) => ({ agent, ...spend }))
      .sort((left, right) => (right.usd ?? 0) - (left.usd ?? 0) || right.tokens - left.tokens);
    return { ...stats, byAgent };
  }

  /** The daily totals per agent: a row per active day, never per turn. */
  #byDay(): DayRow[] {
    return this.#db
      .prepare(
        `SELECT day, agent, SUM(cost_usd) AS usd, SUM(input_tokens + output_tokens) AS tokens, SUM(turns) AS turns
         FROM usage_daily GROUP BY day, agent`,
      )
      .all() as unknown as DayRow[];
  }
}
