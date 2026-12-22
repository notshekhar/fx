/**
 * Usage, as oren core keeps it (`cost.stats`, `usage.steak`,
 * apps/desktop/src/core/handlers/usage.ts): spend over the usual windows and
 * the activity heatmap, both read from the daily totals a trigger keeps.
 * Shapes match loop's `/cost` and `/steak`, so the two apps agree on what a
 * streak is.
 */
import { useCoreRead } from "./agentAccount";

/** One agent's share of the lifetime total. */
export interface AgentSpend {
  readonly agent: string;
  readonly name: string;
  /** Null when none of its turns reported a price. */
  readonly usd: number | null;
  readonly tokens: number;
  readonly turns: number;
}

export interface CostStats {
  readonly todayUsd: number;
  readonly last7Usd: number;
  readonly monthUsd: number;
  readonly lifetimeUsd: number;
  readonly lifetimeTokens: number;
  readonly lifetimeTurns: number;
  readonly byAgent: readonly AgentSpend[];
}

export interface SteakGrid {
  readonly totalTokens: number;
  readonly stats: {
    readonly currentStreak: number;
    readonly longestStreak: number;
    readonly activeDays: number;
    readonly busiestDay: string;
    readonly busiestDayTokens: number;
  };
  readonly weeks: number;
  /** `cells[weekday][week]`, weekday 0 = Sunday: -1 outside the range, 0 no usage, 1..4 quartiles. */
  readonly cells: readonly (readonly number[])[];
  readonly tokens: readonly (readonly number[])[];
  readonly startDay: string;
  readonly monthLabels: readonly string[];
}

export function useCostStats() {
  return useCoreRead<CostStats | null>("cost.stats", {}, null);
}

export function useSteak() {
  return useCoreRead<SteakGrid | null>("usage.steak", {}, null);
}
