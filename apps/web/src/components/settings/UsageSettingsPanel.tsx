/**
 * Settings → Usage: each agent's plan usage, as the agent reports it, and
 * what fx's own record of every turn says the agents cost.
 *
 * Plan usage comes from the agent, not from fx: an agent that reports none
 * gets a plain sentence saying so. Claude reports none for a login made with
 * a long-lived token (`claude setup-token`; measured 2026-12-18 — the SDK
 * says `rate_limits_available: false`), so an empty answer is not a bug.
 */
import { useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import {
  type AgentQuota,
  type QuotaMeter,
  type QuotaPool,
  type UsageTotal,
  useAgentQuota,
  useUsageTotals,
} from "../../loop/agentAccount";
import { Segmented } from "../ui/segmented";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";

type Period = "7d" | "30d" | "all";

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIODS: ReadonlyArray<{ value: Period; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];
const PERIOD_DAYS: Record<Period, number> = { "7d": 7, "30d": 30, all: 0 };

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

function sinceFor(period: Period): number {
  const days = PERIOD_DAYS[period];
  return days === 0 ? 0 : Date.now() - days * DAY_MS;
}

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
          className={cn("h-full rounded-full", percent >= 90 ? "bg-(--fx-agent)" : "bg-foreground/70")}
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

function CostTable({
  totals,
  agentName,
}: {
  readonly totals: readonly UsageTotal[];
  readonly agentName: (agentId: string) => string;
}) {
  if (totals.length === 0) {
    return <p className="px-3 text-muted-foreground text-sm sm:px-4">No turns in this period.</p>;
  }
  return (
    <div className="overflow-x-auto px-3 sm:px-4">
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground text-xs">
          <tr className="border-border/60 border-b">
            <th className="py-2 pr-4 font-medium">Agent · model</th>
            <th className="py-2 pr-4 text-right font-medium">Turns</th>
            <th className="py-2 pr-4 text-right font-medium">Tokens in / out</th>
            <th className="py-2 text-right font-medium">Cost</th>
          </tr>
        </thead>
        <tbody>
          {totals.map((row) => (
            <tr className="border-border/40 border-b last:border-0" key={`${row.agent}/${row.model}`}>
              <td className="py-2 pr-4">
                <span className="text-foreground">{agentName(row.agent)}</span>
                <span className="text-muted-foreground"> · {row.model}</span>
              </td>
              <td className="py-2 pr-4 text-right tabular-nums">{row.turns}</td>
              <td className="py-2 pr-4 text-right tabular-nums text-muted-foreground">
                {compact.format(row.inputTokens + row.cachedTokens)} / {compact.format(row.outputTokens)}
              </td>
              <td className="py-2 text-right tabular-nums">{row.costUsd === null ? "—" : dollars.format(row.costUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function UsageSettingsPanel() {
  const [period, setPeriod] = useState<Period>("30d");
  const since = useMemo(() => sinceFor(period), [period]);
  const { value: totals } = useUsageTotals(since);
  const { value: quotas, loading: quotaLoading } = useAgentQuota();
  const total = totals.reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
  const agentName = (agentId: string) => quotas.find((quota) => quota.agentId === agentId)?.name ?? agentId;

  return (
    <SettingsPageContainer>
      <SettingsSection id="plan-usage" title="Plan usage">
        {quotaLoading && quotas.length === 0 ? (
          <p className="px-3 text-muted-foreground text-sm sm:px-4">Asking the agents…</p>
        ) : (
          quotas.map((quota) => <AgentQuotaRow key={quota.agentId} quota={quota} />)
        )}
      </SettingsSection>
      <SettingsSection
        headerAction={<Segmented onChange={setPeriod} options={PERIODS} value={period} />}
        id="cost"
        title={`Cost · ${dollars.format(total)}`}
      >
        <CostTable agentName={agentName} totals={totals} />
      </SettingsSection>
    </SettingsPageContainer>
  );
}
