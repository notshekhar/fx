import { cn } from "~/lib/utils";
import { useUiStateStore } from "../../uiStateStore";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { parseTimestampDate } from "../../timestampFormat";
import type { SidebarThreadSummary } from "../../types";
import { hasUnseenCompletion, resolveSidebarV2Status } from "../Sidebar.logic";

/** The one status word of a row, in order of what matters most. */
function resolveTopStatus(
  status: ReturnType<typeof resolveSidebarV2Status>,
  isWoke: boolean,
  isUnread: boolean,
) {
  // Status hues follow the system-wide convention set by sidebar v1 and the
  // mobile Live Activity/widgets (amber approval, indigo input, sky working)
  // so a thread reads the same color everywhere it surfaces.
  if (status === "working") {
    return {
      label: "Working",
      icon: "working" as const,
      className:
        "animate-sidebar-working-text text-sky-600 motion-reduce:animate-none dark:text-sky-400",
    };
  }
  if (status === "approval") {
    return { label: "Approval", icon: null, className: "text-amber-700 dark:text-amber-300" };
  }
  if (status === "input") {
    return { label: "Input", icon: null, className: "text-indigo-600 dark:text-indigo-300" };
  }
  if (status === "failed") {
    return { label: "Failed", icon: null, className: "text-red-700 dark:text-red-300" };
  }
  if (isWoke) {
    return {
      label: "Woke",
      icon: "woke" as const,
      className: "text-amber-700 dark:text-amber-300",
    };
  }
  if (isUnread) {
    return {
      label: "Done",
      icon: "done" as const,
      className: "text-emerald-700 dark:text-emerald-300",
    };
  }
  return null;
}

/** How a row should read: its status, whether it is unread or freshly woken, how loud it is. */
export function useThreadRowStatus(input: {
  thread: SidebarThreadSummary;
  threadKey: string;
  wokeAt: string | null;
  isActive: boolean;
}) {
  const { thread, threadKey } = input;
  const lastVisitedAt = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey]);
  const isSelected = useThreadSelectionStore((state) => state.selectedThreadKeys.has(threadKey));

  // Same semantics as v1 (never-visited counts as read): flipping the beta
  // flag must not light up every historical thread as unread.
  const isUnread = hasUnseenCompletion({ ...thread, lastVisitedAt });
  const status = resolveSidebarV2Status(thread);
  // A woken thread reappears at its original position (the sort is
  // deliberately static), so the pill has to carry the weight. Snoozing is
  // an explicit act, so unlike Done, a never-visited woke thread still
  // shows the pill; visiting clears it. An unparseable visit timestamp
  // counts as never-visited — corrupt local data must not eat the wake
  // signal.
  const lastVisitedDate = lastVisitedAt === undefined ? null : parseTimestampDate(lastVisitedAt);
  const wokeAtDate = input.wokeAt === null ? null : parseTimestampDate(input.wokeAt);
  const isWoke = wokeAtDate !== null && (lastVisitedDate === null || lastVisitedDate < wokeAtDate);
  // In-flight rows (working, or waiting on approval/input) fade as a whole:
  // there is nothing for the user to do yet, so prominence is reserved for
  // rows that need a human — done (unread), read-but-unsettled, failed, and
  // freshly woken. The status label keeps its hue, so waiting rows stay
  // findable. In-flight rows recede the same as read-ready ones (inbox-zero:
  // working threads aren't your problem yet) — only the colored status label
  // stands out.
  const isInFlight = status === "working" || status === "approval" || status === "input";
  const shouldRecede =
    (status === "ready" || isInFlight) && !isUnread && !isWoke && !input.isActive && !isSelected;
  const topStatus = resolveTopStatus(status, isWoke, isUnread);
  return { status, topStatus, isInFlight, isSelected, isUnread, isWoke, shouldRecede };
}

export type ThreadRowStatus = ReturnType<typeof useThreadRowStatus>;

// All Sidebar V2 rows share one surface model. Live threads used to look
// like elevated cards while settled threads were plain rows, leaving neither
// a useful hierarchy nor a reliable hover cue. Status now lives in the row
// content; surface is reserved for interaction (hover, multi-select, route).
export function threadRowClassName(
  { isInFlight, isSelected, shouldRecede }: ThreadRowStatus,
  isActive: boolean,
): string {
  return cn(
    "group/v2-row relative w-full cursor-pointer overflow-hidden rounded-md text-left outline-none select-none",
    isActive
      ? "bg-sidebar-row-active text-sidebar-foreground"
      : isSelected
        ? "bg-sidebar-row-selected text-sidebar-foreground"
        : shouldRecede
          ? "text-sidebar-muted-foreground/80 hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
          : "bg-transparent text-sidebar-foreground hover:bg-sidebar-row-hover",
    isInFlight && !isActive && !isSelected && "opacity-70 transition-opacity hover:opacity-100",
  );
}
