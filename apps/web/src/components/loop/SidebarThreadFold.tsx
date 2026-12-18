/**
 * The fold on a sidebar row that has child threads (subthreads, branches).
 *
 * The chevron lives in the row's leading slot, where the state dot sits on
 * every other row, so a parent's title stays on the same left edge as its
 * neighbours and its children hang straight under it. A parent with a state
 * to report keeps its dot and shows the chevron on hover instead.
 */
import { ChevronRightIcon } from "lucide-react";
import { memo, type ReactNode } from "react";

import { cn } from "../../lib/utils";
import { childAttention, descendantsOf } from "./sidebarThreadFamily.logic";
import type { SidebarThreadRow as ThreadRowModel } from "./sidebarThreads.logic";

/** A parent row's fold: whether its children show, and the switch. */
export interface ThreadFold {
  readonly open: boolean;
  readonly toggle: () => void;
}

/** The row is a link: a click on the fold must not also open the thread. */
function stopAndRun(run: () => void) {
  return (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    event.preventDefault();
    event.stopPropagation();
    run();
  };
}

/**
 * The leading slot of a row: its state dot, or on a parent the fold.
 *
 * Always the same width, so every title starts on one left edge whether or
 * not its row reports a state or has children.
 */
export function ThreadLeadingSlot({
  dot,
  hasStatus,
  fold,
  childCount,
}: {
  readonly dot: ReactNode;
  readonly hasStatus: boolean;
  readonly fold?: ThreadFold | undefined;
  readonly childCount: number;
}) {
  if (!fold) return <span className="flex h-5 w-3.5 shrink-0 items-center justify-center">{dot}</span>;
  const label = `${fold.open ? "Hide" : "Show"} ${childCount} child thread${childCount === 1 ? "" : "s"}`;
  return (
    <span
      aria-expanded={fold.open}
      aria-label={label}
      className="flex h-5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded text-sidebar-muted-foreground/60 hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
      onClick={stopAndRun(fold.toggle)}
      role="button"
      tabIndex={-1}
      title={label}
    >
      {hasStatus ? <span className="flex group-hover/thread-row:hidden">{dot}</span> : null}
      <ChevronRightIcon
        aria-hidden
        className={cn(
          "size-3 transition-transform duration-150",
          fold.open && "rotate-90",
          hasStatus && "hidden group-hover/thread-row:block",
        )}
      />
    </span>
  );
}

/**
 * After a folded parent's title: how many threads it hides, and a dot when one
 * of them is asking or working — a folded subthread must not be where a
 * question goes unanswered.
 */
export const FoldedChildrenHint = memo(function FoldedChildrenHint({ row }: { readonly row: ThreadRowModel }) {
  const count = descendantsOf(row).length;
  const attention = childAttention(row);
  return (
    <span className="flex shrink-0 items-center gap-1 text-[10.5px] text-sidebar-muted-foreground/55 tabular-nums">
      +{count}
      {attention ? (
        <span
          aria-hidden
          className={cn(
            "size-1.5 rounded-full",
            attention === "needs-you" ? "bg-warning" : "animate-status-pulse bg-info",
          )}
        />
      ) : null}
    </span>
  );
});
