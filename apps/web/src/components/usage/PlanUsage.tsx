/**
 * Each agent's plan usage, as the agent reports it — the 5-hour and weekly
 * windows, per-model limits.
 *
 * Plan usage comes from the agent, not from oren: an agent that reports none
 * gets a plain sentence saying so. Claude reports none for a login made with
 * a long-lived token (`claude setup-token`; measured 2026-12-18 — the SDK
 * says `rate_limits_available: false`), so an empty answer is not a bug.
 */
import { cn } from "~/lib/utils";
import { type AgentQuota, type QuotaMeter, type QuotaPool } from "../../loop/agentAccount";
import { SettingsRow } from "../settings/settingsLayout";
import { Note } from "./Stat";

function resetLabel(resetsAt: string | null | undefined): string | null {
  if (!resetsAt) return null;
  const date = new Date(resetsAt);
  return Number.isNaN(date.getTime()) ? null : `resets ${date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;
}

function MeterBar({ meter }: { readonly meter: QuotaMeter }) {
  const percent = Math.max(0, Math.min(100, meter.usedPercent ?? 0));
  // The label names the window already ("30d limit"); the raw ISO window ("P30D") adds nothing.
  const details = resetLabel(meter.resetsAt);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-4 text-xs">
        <span className="text-foreground">{meter.label ?? meter.meterId}</span>
        <span className="tabular-nums text-muted-foreground">{Math.round(percent)}% used</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full", percent >= 90 ? "bg-(--oren-agent)" : "bg-foreground/70")}
          style={{ width: `${percent}%` }}
        />
      </div>
      {details ? <div className="text-[11px] text-muted-foreground">{details}</div> : null}
    </div>
  );
}

const POOL_STATE_LABEL: Record<NonNullable<QuotaPool["state"]>, string> = {
  available: "available",
  exhausted: "used up",
  unavailable: "unavailable",
};

/** A pool with no meters to draw is a line of text: its name and state. */
function poolLine(pool: QuotaPool): string | null {
  const name = pool.label ?? pool.description;
  if (!name) return null;
  return pool.state && pool.state !== "available" ? `${name}: ${POOL_STATE_LABEL[pool.state]}` : name;
}

function quotaSummary(quota: AgentQuota): string {
  if (!quota.pools) return `${quota.name} could not be asked — it failed to start.`;
  if (quota.pools.length === 0) return `${quota.name} reports no plan usage for this sign-in.`;
  const lines = quota.pools.filter((pool) => pool.meters.length === 0).map(poolLine).filter(Boolean);
  return lines.join(" · ") || "Plan usage";
}

function AgentQuotaRow({ quota }: { readonly quota: AgentQuota }) {
  const meters = (quota.pools ?? []).flatMap((pool) => pool.meters);
  return (
    <SettingsRow description={quotaSummary(quota)} title={quota.name}>
      {meters.length > 0 ? (
        <div className="space-y-3 pt-2 pb-2">
          {meters.map((meter) => (
            <MeterBar key={meter.meterId} meter={meter} />
          ))}
        </div>
      ) : null}
    </SettingsRow>
  );
}

export function PlanUsage({ quotas, loading }: { quotas: readonly AgentQuota[]; loading: boolean }) {
  if (loading && quotas.length === 0) return <Note>Asking the agents…</Note>;
  return quotas.map((quota) => <AgentQuotaRow key={quota.agentId} quota={quota} />);
}
