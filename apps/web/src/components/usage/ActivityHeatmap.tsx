/**
 * How much you use the agents, day by day — loop's `/steak`: streaks across
 * the top, a GitHub-style year of squares below. Core lays the grid out with
 * loop's own `buildSteakGrid`; only colour is decided here.
 */
import { cn } from "~/lib/utils";
import type { SteakGrid } from "../../loop/usage";
import { compact } from "./format";
import { Note, Stat, StatRow } from "./Stat";

/** Shade per level. -1 is outside the range and must not draw: it lines the first week up with the calendar. */
const LEVEL_CLASS: Readonly<Record<number, string>> = {
  [-1]: "bg-transparent",
  0: "bg-muted",
  1: "bg-primary/25",
  2: "bg-primary/45",
  3: "bg-primary/70",
  4: "bg-primary",
};
const WEEKDAY_LABELS = ["", "Mon", "", "Wed", "", "Fri", ""];
const CELL = "size-[11px] shrink-0 rounded-[2px]";

/** The grid's first day plus `days`, as a reader writes a date. */
function dayAfter(startDay: string, days: number): string {
  const [year, month, day] = startDay.split("-").map(Number);
  if (!year || !month || !day) return "";
  return new Date(year, month - 1, day + days).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function MonthLabels({ labels }: { labels: readonly string[] }) {
  return (
    <div className="flex gap-[3px] ps-8">
      {labels.map((label, week) => (
        // Columns are weeks and have no identity beyond position.
        // eslint-disable-next-line react/no-array-index-key
        <span key={week} className="w-[11px] shrink-0 overflow-visible text-[10px] whitespace-nowrap text-muted-foreground/60">
          {label}
        </span>
      ))}
    </div>
  );
}

function Weeks({ grid }: { grid: SteakGrid }) {
  return (
    <div className="flex gap-[3px]">
      <div className="flex w-8 shrink-0 flex-col gap-[3px]">
        {WEEKDAY_LABELS.map((label, weekday) => (
          // eslint-disable-next-line react/no-array-index-key
          <span key={weekday} className="h-[11px] text-[10px] leading-[11px] text-muted-foreground/60">
            {label}
          </span>
        ))}
      </div>
      <div className="flex flex-col gap-[3px]">
        {grid.cells.map((row, weekday) => (
          // eslint-disable-next-line react/no-array-index-key
          <div key={weekday} className="flex gap-[3px]">
            {row.map((level, week) => {
              const tokens = grid.tokens[weekday]?.[week] ?? 0;
              const date = dayAfter(grid.startDay, week * 7 + weekday);
              return (
                <div
                  // eslint-disable-next-line react/no-array-index-key
                  key={week}
                  className={cn(CELL, LEVEL_CLASS[level] ?? "bg-muted")}
                  title={level < 0 ? undefined : `${date}: ${tokens > 0 ? `${compact.format(tokens)} tokens` : "no usage"}`}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex items-center gap-1.5 ps-8 pt-1 text-[10px] text-muted-foreground/60">
      <span>Less</span>
      {[0, 1, 2, 3, 4].map((level) => (
        <span key={level} className={cn(CELL, LEVEL_CLASS[level])} />
      ))}
      <span>More</span>
    </div>
  );
}

export function ActivityHeatmap({ grid }: { grid: SteakGrid | null }) {
  if (!grid) return <Note>Building the heatmap…</Note>;
  const { stats } = grid;
  return (
    <>
      <StatRow>
        <Stat label="Current streak" value={`${stats.currentStreak} ${stats.currentStreak === 1 ? "day" : "days"}`} />
        <Stat label="Longest streak" value={`${stats.longestStreak} ${stats.longestStreak === 1 ? "day" : "days"}`} />
        <Stat label="Active days" value={String(stats.activeDays)} />
        <Stat label="Tokens this year" value={compact.format(grid.totalTokens)} />
      </StatRow>
      <div className="overflow-x-auto px-3 pt-2 pb-1 sm:px-4">
        <div className="inline-flex flex-col gap-1">
          <MonthLabels labels={grid.monthLabels} />
          <Weeks grid={grid} />
          <Legend />
        </div>
      </div>
      <Note>
        {stats.busiestDay
          ? `Busiest day: ${dayAfter(stats.busiestDay, 0)}, ${compact.format(stats.busiestDayTokens)} tokens.`
          : "No turns in the last year yet."}
      </Note>
    </>
  );
}
