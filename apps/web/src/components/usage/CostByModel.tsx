/** What each agent and model cost over a period — oren's record of every turn, read from the daily totals. */
import { Rows3Icon } from "lucide-react";
import { useMemo, useState } from "react";

import { type UsageTotal, useUsageTotals } from "../../loop/agentAccount";
import { SettingsSection } from "../settings/settingsLayout";
import { Segmented } from "../ui/segmented";
import { compact, dollars } from "./format";

type Period = "7d" | "30d" | "all";

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIODS: ReadonlyArray<{ value: Period; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];
const PERIOD_DAYS: Record<Period, number> = { "7d": 7, "30d": 30, all: 0 };

function sinceFor(period: Period): number {
  const days = PERIOD_DAYS[period];
  return days === 0 ? 0 : Date.now() - days * DAY_MS;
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

export function CostByModel({ agentName }: { readonly agentName: (agentId: string) => string }) {
  const [period, setPeriod] = useState<Period>("30d");
  const since = useMemo(() => sinceFor(period), [period]);
  const { value: totals } = useUsageTotals(since);
  const total = totals.reduce((sum, row) => sum + (row.costUsd ?? 0), 0);
  return (
    <SettingsSection
      headerAction={<Segmented onChange={setPeriod} options={PERIODS} value={period} />}
      icon={<Rows3Icon className="size-4 text-muted-foreground/80" />}
      id="cost-by-model"
      title={`By model · ${dollars.format(total)}`}
    >
      <CostTable agentName={agentName} totals={totals} />
    </SettingsSection>
  );
}
