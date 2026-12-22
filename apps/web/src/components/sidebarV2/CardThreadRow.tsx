import {
  AlarmClockIcon,
  CheckIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  ServerIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import type { SidebarThreadSummary } from "../../types";
import { resolveWorkingStartedAt } from "../Sidebar.logic";
import { ProjectFavicon } from "../ProjectFavicon";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { Tooltip, TooltipTrigger } from "../ui/tooltip";
import { threadTimeLabel } from "./threadTimeLabels";
import { SnoozePopoverButton, useSnoozeMenu } from "./SnoozePopoverButton";
import type { ThreadDetails } from "./useThreadDetails";
import type { ThreadRowProps } from "./threadRowProps";
import type { ThreadRowStatus } from "./useThreadRowStatus";
import type { ThreadRowActions } from "./useThreadRowHandlers";
import { JumpHintBadge, WorkingDuration } from "./ThreadRowBadges";
import type { ThreadRowViewProps } from "./threadRowViewProps";

interface CardThread {
  thread: SidebarThreadSummary;
}

/** The card's status word at rest, or how long ago the thread was last used. */
function CardStatusLabel(props: CardThread & { rowStatus: ThreadRowStatus }) {
  "use no memo"; // Relative times read the clock on every render.
  const { thread } = props;
  const { status, topStatus } = props.rowStatus;
  if (!topStatus) return threadTimeLabel(thread);
  return (
    <span className={cn("inline-flex items-center gap-1 font-medium", topStatus.className)}>
      {topStatus.icon === "working" ? (
        <CircleDashedIcon aria-hidden className="size-4 shrink-0" />
      ) : topStatus.icon === "done" ? (
        <CircleCheckIcon aria-hidden className="size-4 shrink-0" />
      ) : topStatus.icon === "woke" ? (
        <AlarmClockIcon aria-hidden className="size-4 shrink-0" />
      ) : null}
      {/* The label alone is the live region: a role="status"
          wrapper around the ticking duration would make
          screen readers announce every second. */}
      <span role="status">{topStatus.label}</span>
      {status === "working" ? (
        <span aria-hidden>
          <WorkingDuration startedAt={resolveWorkingStartedAt(thread)} />
        </span>
      ) : null}
    </span>
  );
}

function CardStatusSlot(props: {
  row: ThreadRowProps;
  rowStatus: ThreadRowStatus;
  actions: ThreadRowActions;
}) {
  "use no memo"; // The snooze check and the time label read the clock on every render.
  const { settlementSupported, snoozeSupported, thread } = props.row;
  const { showSnoozeButton, snoozeMenuOpen, setSnoozeMenuOpen } = useSnoozeMenu(
    thread,
    snoozeSupported,
  );
  return (
    // The visible state owns this slot's width: status at rest,
    // actions on hover/keyboard focus or while the popover is open. Keeping
    // the hidden state out of flow lets the project label reclaim
    // space without either state overlapping it.
    <span className="group/v2-status-slot relative ml-auto flex h-5 min-w-8 shrink-0 items-stretch justify-end text-xs">
      {/* pointer-events-none: while hovered this label is absolute
          + opacity-0, which paints it ABOVE the in-flow settle/snooze
          buttons; without it the invisible label eats their clicks. */}
      <span
        className={cn(
          "pointer-events-none self-center justify-self-end tabular-nums text-muted-foreground/80 transition-opacity group-has-[:focus-visible]/v2-status-slot:absolute group-has-[:focus-visible]/v2-status-slot:right-0 group-has-[:focus-visible]/v2-status-slot:opacity-0 group-hover/v2-row:absolute group-hover/v2-row:right-0 group-hover/v2-row:opacity-0",
          snoozeMenuOpen && "absolute right-0 opacity-0",
        )}
      >
        <CardStatusLabel thread={thread} rowStatus={props.rowStatus} />
      </span>
      {settlementSupported || showSnoozeButton ? (
        <span
          className={cn(
            // focus-visible, not focus-within: a mouse click leaves
            // the Settle button focused, and a plain focus-within
            // would keep the controls pinned over the status label
            // once the pointer moves away (e.g. after a failed
            // settle) instead of cross-fading back.
            "absolute inset-y-0 right-0 flex items-stretch opacity-0 transition-opacity has-[:focus-visible]:static has-[:focus-visible]:opacity-100 group-hover/v2-row:static group-hover/v2-row:opacity-100",
            snoozeMenuOpen && "static opacity-100",
          )}
        >
          {showSnoozeButton ? (
            <SnoozePopoverButton
              open={snoozeMenuOpen}
              onOpenChange={setSnoozeMenuOpen}
              onSnooze={props.actions.handleSnoozePreset}
            />
          ) : null}
          {settlementSupported ? (
            <button
              type="button"
              aria-label="Settle thread"
              onClick={props.actions.handleSettleClick}
              className="-mr-1 inline-flex cursor-pointer items-center gap-1 rounded-md bg-transparent px-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <CheckIcon className="size-3.5" />
              Settle
            </button>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

/** The thread's machine and agent marks. */
function TrailingRowIcons(props: CardThread & { details: ThreadDetails; isRemote: boolean }) {
  const { isRemote, thread } = props;
  const { driverKind, modelInstanceId } = props.details;
  return (
    <span aria-hidden className="pointer-events-none inline-flex shrink-0 items-center gap-1">
      {isRemote ? (
        <span className="inline-flex shrink-0 items-center text-sidebar-muted-foreground/80">
          <ServerIcon aria-hidden className="size-3.5" />
        </span>
      ) : null}
      {driverKind ? (
        <span className="inline-flex shrink-0 items-center opacity-60">
          <ProviderInstanceIcon
            driverKind={driverKind}
            displayName={thread.session?.providerName ?? modelInstanceId}
            className="size-4"
            iconClassName="size-3.5"
            badgeClassName="h-2.5 min-w-2.5 px-0 text-[6px] -bottom-0.5 -right-0.5"
          />
        </span>
      ) : null}
    </span>
  );
}

function latestTurnDiff(
  thread: SidebarThreadSummary,
): { insertions: number; deletions: number } | null {
  // Shells don't carry checkpoint summaries; diff stats render only when the
  // shell projection grows them. Kept as a seam so the row layout is ready.
  void thread;
  return null;
}

/** Branch, pull request and diff: the card's third line. */
function CardMetaLine(props: {
  thread: SidebarThreadSummary;
  prBadge: ReactNode;
  diff: ReturnType<typeof latestTurnDiff>;
  trailingIcons: ReactNode;
}) {
  const { diff, prBadge, thread, trailingIcons } = props;
  return (
    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground/80">
      {thread.branch ? (
        <span className="min-w-0 flex-1 truncate whitespace-nowrap">{thread.branch}</span>
      ) : (
        <span className="flex-1" />
      )}
      {prBadge}
      {diff ? (
        <span className="shrink-0 font-mono">
          <span className="text-emerald-600 dark:text-emerald-400">+{diff.insertions}</span>{" "}
          <span className="text-red-600 dark:text-red-400">−{diff.deletions}</span>
        </span>
      ) : null}
      <span className="ml-auto inline-flex shrink-0 items-center">{trailingIcons}</span>
    </div>
  );
}

/** A live thread as a full card. */
export function CardThreadRow(props: ThreadRowViewProps) {
  "use no memo"; // Its time label reads the clock, so it must render whenever the row does.
  const { prBadge, row, rowStatus } = props;
  const { thread } = row;
  const diff = latestTurnDiff(thread);

  // The third line carries branch, PR and diff — all of which
  // upstream's worktree/PR workflow fills in and a plain loop thread does not.
  // With none of them the row was spending 18px on an empty strip with two
  // icons parked at its right edge, which is what made a short list of threads
  // look padded out. When there is nothing to say, the line goes and the icons
  // ride along with the title instead.
  const hasThreadMetaLine = Boolean(thread.branch || prBadge || diff);
  const isRemote =
    row.currentEnvironmentId !== null && thread.environmentId !== row.currentEnvironmentId;
  const trailingIcons = (
    <TrailingRowIcons thread={thread} details={props.details} isRemote={isRemote} />
  );

  return (
    <li
      data-thread-item
      className={cn(
        "list-none py-0.5 [content-visibility:auto]",
        hasThreadMetaLine
          ? "[contain-intrinsic-size:auto_96px]"
          : "[contain-intrinsic-size:auto_68px]",
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <div
              role="button"
              tabIndex={0}
              data-testid="sidebar-v2-row-card"
              aria-busy={thread.titleRegeneration != null || undefined}
              className={props.className}
              {...props.gestures}
            />
          }
        >
          <div
            className={cn(
              "relative z-10 px-[var(--sidebar-row-content-inset)] py-[var(--sidebar-content-inset)]",
              hasThreadMetaLine ? "h-[4.875rem]" : "h-[3.75rem]",
            )}
          >
            <div className="flex h-5 min-w-0 items-center gap-1.5">
              <ProjectFavicon
                environmentId={thread.environmentId}
                cwd={row.projectCwd ?? ""}
                className="size-4 shrink-0"
              />
              {row.projectTitle ? (
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-xs text-muted-foreground/85",
                    rowStatus.shouldRecede ? "font-normal" : "font-medium",
                  )}
                >
                  {row.projectTitle}
                </span>
              ) : (
                <span className="flex-1" />
              )}
              <CardStatusSlot row={row} rowStatus={rowStatus} actions={props.actions} />
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-1.5">
              {props.title}
              {hasThreadMetaLine ? null : trailingIcons}
            </div>
            {hasThreadMetaLine ? (
              <CardMetaLine
                thread={thread}
                prBadge={prBadge}
                diff={diff}
                trailingIcons={trailingIcons}
              />
            ) : null}
          </div>
          {row.jumpLabel ? <JumpHintBadge label={row.jumpLabel} /> : null}
        </TooltipTrigger>
        {props.tooltip}
      </Tooltip>
    </li>
  );
}
