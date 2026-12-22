import { memo, use } from "react";
import { GutterRow } from "../TimelineGutter";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { ProposedPlanCard } from "../ProposedPlanCard";
import { cn } from "~/lib/utils";
import { AssistantTimelineRow } from "./AssistantTimelineRow";
import { UserTimelineRow } from "./UserTimelineRow";
import { WorkGroupSection, WorkGroupToggleTimelineRow } from "./WorkGroupRows";
import { WorkingTimelineRow } from "./WorkingTimelineRow";
import { TimelineRowCtx } from "./rowContext";
import type { MessagesTimelineRow, TimelineRowOf } from "./rowTypes";

export const TimelineRowContent = memo(function TimelineRowContent({
  row,
}: {
  row: MessagesTimelineRow;
}) {
  const { agent: threadAgent, agentsByInstance } = use(TimelineRowCtx);
  const agent = (row.markAgent ? agentsByInstance.get(row.markAgent) : undefined) ?? threadAgent;
  return (
    <div
      className={cn(
        // Commentary (non-terminal assistant) rows carry no metadata row, so
        // they sit closer to the work that follows them.
        (row.kind === "message" && row.message.role === "assistant" && !row.showAssistantMeta) ||
          row.kind === "work" ||
          row.kind === "work-toggle"
          ? "pb-3"
          : "pb-4",
        row.kind === "message" && row.message.role === "assistant" ? "group/assistant" : null,
      )}
      data-timeline-row-id={row.id}
      data-timeline-row-kind={row.kind}
      data-message-id={row.kind === "message" ? row.message.id : undefined}
      data-message-role={row.kind === "message" ? row.message.role : undefined}
    >
      <GutterRow
        agent={agent}
        mark={row.mark}
        queued={row.kind === "message" && row.message.queued === true}
      >
        {row.kind === "work" ? (
          <WorkGroupSection groupedEntries={row.groupedEntries} live={row.live === true} />
        ) : null}
        {row.kind === "work-toggle" ? <WorkGroupToggleTimelineRow row={row} /> : null}
        {row.kind === "turn-fold" ? <TurnFoldTimelineRow row={row} /> : null}
        {row.kind === "message" && row.message.role === "user" ? (
          <UserTimelineRow row={row} />
        ) : null}
        {row.kind === "message" && row.message.role === "assistant" ? (
          <AssistantTimelineRow row={row} />
        ) : null}
        {row.kind === "proposed-plan" ? <ProposedPlanTimelineRow row={row} /> : null}
        {row.kind === "working" ? <WorkingTimelineRow row={row} /> : null}
      </GutterRow>
    </div>
  );
});

function TurnFoldTimelineRow({ row }: { row: TimelineRowOf<"turn-fold"> }) {
  const ctx = use(TimelineRowCtx);
  const Icon = row.expanded ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div className="border-b border-border/60 pb-2 pt-1">
      <button
        type="button"
        aria-expanded={row.expanded}
        data-scroll-anchor-ignore
        onClick={() => ctx.onToggleTurnFold(row.turnId)}
        className="flex cursor-pointer select-none items-center gap-1 rounded-md px-1 text-xs text-muted-foreground tabular-nums transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
      >
        <span>{row.label}</span>
        <Icon className="size-3.5" />
      </button>
    </div>
  );
}

function ProposedPlanTimelineRow({
  row,
}: {
  row: Extract<MessagesTimelineRow, { kind: "proposed-plan" }>;
}) {
  const ctx = use(TimelineRowCtx);

  return (
    <div className="min-w-0 px-1 py-0.5">
      <ProposedPlanCard
        planMarkdown={row.proposedPlan.planMarkdown}
        environmentId={ctx.activeThreadEnvironmentId}
        threadRef={ctx.threadRef ?? undefined}
        cwd={ctx.markdownCwd}
        workspaceRoot={ctx.workspaceRoot}
      />
    </div>
  );
}
