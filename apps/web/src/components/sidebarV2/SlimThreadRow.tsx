import { AlarmClockIcon, AlarmClockOffIcon, CheckIcon, Undo2Icon } from "lucide-react";
import { cn } from "~/lib/utils";
import { ZedThread } from "../icons/zed";
import { ProjectFavicon } from "../ProjectFavicon";
import { Tooltip, TooltipTrigger } from "../ui/tooltip";
import { settledTimeLabel, threadTimeLabel } from "./threadTimeLabels";
import type { ThreadRowProps } from "./threadRowProps";
import type { ThreadRowActions } from "./useThreadRowHandlers";
import { JumpHintBadge } from "./ThreadRowBadges";
import type { ThreadRowViewProps } from "./threadRowViewProps";

/** What a slim row says at its right edge: when it wakes, that it woke, or its age. */
function SlimRowLabel(props: { row: ThreadRowProps; isWoke: boolean }) {
  "use no memo"; // Relative times read the clock on every render.
  const { snoozeWakeLabelText, thread, variantAction } = props.row;
  if (variantAction === "unsnooze" && snoozeWakeLabelText !== null) {
    // Snoozed rows show when they come BACK, not when they were
    // last touched — the return ticket is the row's whole story.
    return (
      <span className="text-xs text-blue-600 tabular-nums dark:text-blue-400">
        {snoozeWakeLabelText}
      </span>
    );
  }
  if (props.isWoke) {
    // A wake can land straight in the settled tail (e.g. PR
    // merged while snoozed); the signal must survive the trip.
    return (
      <span
        role="status"
        aria-label="Woke from snooze"
        className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300"
      >
        <AlarmClockIcon aria-hidden className="size-3" />
        Woke
      </span>
    );
  }
  return (
    <span className="text-xs">
      {variantAction === "unsettle" ? settledTimeLabel(thread) : threadTimeLabel(thread)}
    </span>
  );
}

/** The one thing a slim row offers on hover: wake it, un-settle it or settle it. */
function SlimRowAction(props: { row: ThreadRowProps; actions: ThreadRowActions }) {
  const { settlementSupported, snoozeSupported, variantAction } = props.row;
  const { handleSettleClick, handleUnsettleClick, handleUnsnoozeClick } = props.actions;
  if (variantAction === "unsnooze") {
    if (!snoozeSupported) return null;
    return (
      <button
        type="button"
        aria-label="Wake thread now"
        onClick={handleUnsnoozeClick}
        className="absolute inset-y-0 right-0 inline-flex cursor-pointer items-center gap-1 rounded-md bg-transparent px-2 text-xs text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/v2-row:opacity-100"
      >
        <AlarmClockOffIcon className="size-3" />
      </button>
    );
  }
  if (!settlementSupported) return null;
  if (variantAction === "unsettle") {
    return (
      <button
        type="button"
        aria-label="Un-settle thread"
        onClick={handleUnsettleClick}
        className="absolute inset-y-0 right-0 -mr-1 inline-flex cursor-pointer items-center gap-1 rounded-md bg-transparent px-1.5 text-xs text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/v2-row:opacity-100"
      >
        <Undo2Icon className="mb-px size-3.5" />
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-label="Settle thread"
      onClick={handleSettleClick}
      className="absolute inset-y-0 right-0 inline-flex cursor-pointer items-center gap-1 rounded-md bg-transparent px-2 text-xs text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/v2-row:opacity-100"
    >
      <CheckIcon className="size-3" />
    </button>
  );
}

/** A parked thread (snoozed or settled) as a single quiet line. */
export function SlimThreadRow(props: ThreadRowViewProps) {
  "use no memo"; // Its label reads the clock, so it must render whenever the row does.
  const { row } = props;
  return (
    <li
      data-thread-item
      className="list-none [content-visibility:auto] [contain-intrinsic-size:auto_34px]"
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <div
              role="button"
              tabIndex={0}
              data-testid="sidebar-v2-row-slim"
              aria-busy={row.thread.titleRegeneration != null || undefined}
              className={cn(props.className, "flex h-9 items-center gap-2.5 px-2.5")}
              {...props.gestures}
            />
          }
        >
          {/* Settled history recedes: dimmed favicon at rest, restored on
            hover so the tail stays scannable when you're hunting. */}
          <span
            className={cn(
              "shrink-0 transition-opacity",
              !row.isActive &&
                "opacity-40 grayscale group-hover/v2-row:opacity-100 group-hover/v2-row:grayscale-0",
            )}
          >
            <ProjectFavicon
              environmentId={row.thread.environmentId}
              cwd={row.projectCwd ?? ""}
              className="size-4"
              fallbackIcon={ZedThread}
            />
          </span>
          {props.title}
          {/* The PR badge stays outside the hover-fading slot: it must
            remain visible AND clickable while the row is hovered. Only
            the time/jump label yields to the settle affordance. */}
          {props.prBadge}
          <span className="relative ml-auto flex h-6 min-w-8 shrink-0 items-center justify-end">
            <span className="inline-flex justify-end tabular-nums text-muted-foreground/80 transition-opacity group-hover/v2-row:opacity-0">
              <SlimRowLabel row={row} isWoke={props.rowStatus.isWoke} />
            </span>
            <SlimRowAction row={row} actions={props.actions} />
          </span>
          {row.jumpLabel ? <JumpHintBadge label={row.jumpLabel} /> : null}
        </TooltipTrigger>
        {props.tooltip}
      </Tooltip>
    </li>
  );
}
