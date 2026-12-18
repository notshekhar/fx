/** Spend today, this week, this month and ever, and which agent it went to — loop's `/cost`. */
import type { CostStats } from "../../loop/usage";
import { compact, usd } from "./format";
import { Note, Stat, StatRow } from "./Stat";

function AgentShares({ stats }: { stats: CostStats }) {
  const top = Math.max(...stats.byAgent.map((row) => row.usd ?? 0), 0);
  return (
    <ul className="space-y-2 px-3 pt-2 sm:px-4">
      {stats.byAgent.map((row) => (
        <li key={row.agent} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-foreground">{row.name}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {compact.format(row.tokens)} tokens · {row.turns} turns ·{" "}
              <span className="text-foreground">{row.usd === null ? "no price" : usd(row.usd)}</span>
            </span>
          </div>
          <div className="h-1 overflow-hidden rounded-[1px] bg-muted">
            <div className="h-full bg-primary" style={{ width: `${top > 0 ? ((row.usd ?? 0) / top) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CostSummary({ stats }: { stats: CostStats | null }) {
  if (!stats) return <Note>Reading what the agents cost…</Note>;
  if (stats.lifetimeTurns === 0) return <Note>Nothing yet — costs show up here after the first turn.</Note>;
  return (
    <>
      <StatRow>
        <Stat label="Today" value={usd(stats.todayUsd)} />
        <Stat label="Last 7 days" value={usd(stats.last7Usd)} />
        <Stat label="This month" value={usd(stats.monthUsd)} />
        <Stat hint={`${compact.format(stats.lifetimeTokens)} tokens`} label="Lifetime" value={usd(stats.lifetimeUsd)} />
      </StatRow>
      <AgentShares stats={stats} />
    </>
  );
}
