/**
 * The plan limits Claude's adapter sends beside its context readings
 * (`_meta._claude/rateLimit`). They belong to the account, not to a thread, so
 * the last ones are kept per agent: any thread's popup shows what the newest
 * turn on that account learned.
 */
import type { Settings } from "../store/settings.js";

/** One plan window (5-hour, 7-day): how much is used, and when it resets. */
export interface PlanLimit {
  readonly id: string;
  /** 0–1. */
  readonly utilization: number;
  /** Epoch seconds. */
  readonly resetsAt?: number;
}

type Rec = Record<string, unknown>;

const settingKey = (agentId: string) => `agent.${agentId}.planLimits`;

export function planLimitsOf(meta: Rec | null | undefined): PlanLimit[] {
  const windows = (meta?.["_claude/rateLimit"] as Rec | undefined)?.["unifiedWindows"] as Rec | undefined;
  return Object.entries(windows ?? {}).flatMap(([id, value]) => {
    const window = value as Rec | null;
    if (typeof window?.["utilization"] !== "number") return [];
    const resetsAt = window["resetsAt"];
    return [{ id, utilization: window["utilization"], ...(typeof resetsAt === "number" ? { resetsAt } : {}) }];
  });
}

/** Keeps what was reported; a window this report leaves out keeps its last reading. */
export function rememberPlanLimits(settings: Settings, agentId: string, limits: readonly PlanLimit[]): void {
  if (limits.length === 0) return;
  const reported = new Set(limits.map((limit) => limit.id));
  const kept = (settings.get<PlanLimit[]>(settingKey(agentId)) ?? []).filter((limit) => !reported.has(limit.id));
  settings.set(settingKey(agentId), [...kept, ...limits]);
}

/** The agent's limits still running: a window that has reset since is unknown, not full. */
export function currentPlanLimits(settings: Settings, agentId: string, now = Date.now()): PlanLimit[] {
  return (settings.get<PlanLimit[]>(settingKey(agentId)) ?? []).filter(
    (limit) => limit.resetsAt === undefined || limit.resetsAt * 1000 > now,
  );
}
