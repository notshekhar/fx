import { memo, use, useMemo } from "react";
import {
  workEntryIndicatesToolNeutralStatus,
  workLogEntryIsToolLike,
  type WorkLogEntry,
} from "../../../session-logic";
import { LoopToolGroupRow } from "../../loop/LoopToolGroupRow";
import { groupWorkRuns, workRunItemOf } from "../../loop/loopVerbGroup";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "~/lib/utils";
import { WorkEntryRow } from "./WorkEntryRow";
import { TimelineRowCtx } from "./rowContext";
import type { TimelineRowOf } from "./rowTypes";

/** Renders one or more already-derived work log rows. Overflow expansion is modeled as LegendList data. */
export const WorkGroupSection = memo(function WorkGroupSection({
  groupedEntries,
  live,
}: {
  groupedEntries: WorkLogEntry[];
  /** The turn is still on the last run here — its header says "Working for". */
  live: boolean;
}) {
  const { workspaceRoot } = use(TimelineRowCtx);
  const nonEmptyEntries = useMemo(
    () => groupedEntries.filter((entry) => !workEntryIndicatesToolNeutralStatus(entry)),
    [groupedEntries],
  );
  const onlyToolEntries = nonEmptyEntries.every((entry) => workLogEntryIsToolLike(entry));
  const groupLabel = onlyToolEntries
    ? nonEmptyEntries.length === 1
      ? "1 tool call"
      : `${nonEmptyEntries.length} tool calls`
    : "Work Log";

  // Thoughts and calls between two answers fold into one header — the same
  // fold the terminal makes, with the same vocabulary. Whatever is still
  // running stays visible under the header: it is the step worth watching.
  const runs = useMemo(() => groupWorkRuns(nonEmptyEntries, workRunItemOf), [nonEmptyEntries]);
  const renderEntry = (workEntry: WorkLogEntry) => (
    <WorkEntryRow key={workEntry.id} workEntry={workEntry} workspaceRoot={workspaceRoot} />
  );

  if (nonEmptyEntries.length === 0) return null;

  return (
    <section className="-mx-1 space-y-0.5 px-1 py-0.5" aria-label={groupLabel}>
      {!onlyToolEntries && (
        <p className="px-0.5 pb-0.5 font-medium text-[11px] text-muted-foreground/80">
          {groupLabel}
        </p>
      )}
      <div className="space-y-px">
        {runs.map((run, index) =>
          run.kind === "single" ? (
            renderEntry(run.item)
          ) : (
            <LoopToolGroupRow
              sentence={run.sentence}
              // The head's id: a run is identified by where it starts, and a
              // step joining the end must not reset the open/closed state.
              key={run.items[0]!.id}
              shown={run.shown.length > 0 ? run.shown.map(renderEntry) : undefined}
              working={run.running || (live && index === runs.length - 1)}
            >
              {run.items.map(renderEntry)}
            </LoopToolGroupRow>
          ),
        )}
      </div>
    </section>
  );
});

export function WorkGroupToggleTimelineRow({ row }: { row: TimelineRowOf<"work-toggle"> }) {
  const ctx = use(TimelineRowCtx);
  const labelNoun = row.onlyToolEntries
    ? row.hiddenCount === 1
      ? "tool call"
      : "tool calls"
    : row.hiddenCount === 1
      ? "log entry"
      : "log entries";

  return (
    <button
      type="button"
      className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-0.5 py-0.5 text-left text-[12px] leading-5 transition-colors duration-150 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
      aria-expanded={row.expanded}
      onClick={(event) => {
        const anchorElement =
          event.currentTarget.closest<HTMLElement>("[data-timeline-row-id]") ?? event.currentTarget;
        ctx.onToggleWorkGroup(row.groupId, anchorElement);
      }}
    >
      <span className="flex size-5 shrink-0 items-center justify-center text-muted-foreground/80">
        <ChevronDownIcon
          className={cn(
            "size-3.5 shrink-0 opacity-70 transition-transform duration-200",
            row.expanded && "rotate-180",
          )}
        />
      </span>
      {row.expanded ? (
        <span className="font-medium text-foreground/82">
          Show fewer {row.onlyToolEntries ? "tool calls" : "log entries"}
        </span>
      ) : (
        <span className="font-medium text-foreground/82">
          +{row.hiddenCount} previous {labelNoun}
        </span>
      )}
    </button>
  );
}
