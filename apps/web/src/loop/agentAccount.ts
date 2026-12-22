/**
 * What oren core knows about each agent beyond its chats: the agent-level
 * settings oren offers (compaction), what every turn cost, and each agent's
 * plan usage as the agent reports it (ACP's `quota/status`).
 */
import { useCallback, useEffect, useState } from "react";

import { loopCall } from "./transport";

export interface AgentSettingValue {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly value: boolean;
}

export interface UsageTotal {
  readonly agent: string;
  readonly model: string;
  readonly turns: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens: number;
  /** Null when no turn of this model reported a price. */
  readonly costUsd: number | null;
}

export interface QuotaMeter {
  readonly meterId: string;
  readonly label?: string | null;
  readonly usedPercent?: number | null;
  readonly window?: string | null;
  readonly resetsAt?: string | null;
}

export interface QuotaPool {
  readonly poolId: string;
  readonly label?: string | null;
  readonly description?: string | null;
  /** The account's usage page, where the agent has one. */
  readonly url?: string | null;
  readonly state?: "available" | "exhausted" | "unavailable" | null;
  readonly meters: readonly QuotaMeter[];
}

export interface AgentQuota {
  readonly agentId: string;
  readonly name: string;
  /** Absent when the agent could not be asked (it failed to start). */
  readonly pools?: readonly QuotaPool[];
  readonly checkedAt?: number;
}

/** One core read, with a way to read it again. */
export function useCoreRead<T>(method: string, params: Record<string, unknown>, fallback: T) {
  const [value, setValue] = useState<T>(fallback);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify(params);
  const reload = useCallback(() => {
    setLoading(true);
    return loopCall<T>(method, JSON.parse(key) as Record<string, unknown>)
      .then(setValue)
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [method, key]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { value, loading, reload };
}

const NO_SETTINGS: readonly AgentSettingValue[] = [];
const NO_TOTALS: readonly UsageTotal[] = [];
const NO_QUOTA: readonly AgentQuota[] = [];

export function useAgentSettings() {
  const { value, reload } = useCoreRead("settings.list", {}, NO_SETTINGS);
  const set = useCallback(
    async (key: string, next: boolean) => {
      await loopCall("settings.set", { key, value: next });
      await reload();
    },
    [reload],
  );
  return { settings: value, set };
}

export function useUsageTotals(since: number) {
  return useCoreRead("usage.totals", { since }, NO_TOTALS);
}

/** Every enabled agent's plan usage, or just `agentId`'s — asking one never starts the others. */
export function useAgentQuota(agentId?: string) {
  return useCoreRead("quota.status", agentId === undefined ? {} : { agentId }, NO_QUOTA);
}
