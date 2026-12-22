/**
 * A run of work — thoughts and tool calls between two answers — folded into
 * one muted line, Delta's way: `Ran 2 commands, read a file, thought ›`.
 *
 * While the turn is still on the run the line shimmers, and whatever is
 * running right now stays on screen under it — the step worth watching is
 * never folded away. Opened, the steps sit under a thin left rule.
 */
import { ChevronRightIcon } from "lucide-react";
import { memo, useState, type ReactNode } from "react";

import { cn } from "../../lib/utils";

export const LoopToolGroupRow = memo(function LoopToolGroupRow({
  working,
  sentence,
  children,
  shown,
}: {
  working: boolean;
  /** What the run did: `Ran 2 commands, thought`. */
  sentence: string;
  /** Every member, in order — what an open group shows. */
  children: ReactNode;
  /** What a closed group still shows: the steps running right now. */
  shown?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const body = expanded ? children : shown;

  return (
    <div className="py-px">
      <button
        aria-expanded={expanded}
        className={cn(
          // The negative margin cancels the padding, so the sentence stays
          // aligned with the message text while the hover box gets even room
          // on both sides.
          "group/run -mx-1.5 flex w-fit max-w-full cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-left transition-colors",
          "hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
        )}
        onClick={() => setExpanded((value) => !value)}
        type="button"
      >
        <span
          className={cn(
            "min-w-0 truncate text-muted-foreground text-sm",
            working && "loop-gen-shimmer",
          )}
        >
          {sentence}
        </span>
        <ChevronRightIcon
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground/80 transition-transform duration-150",
            expanded && "rotate-90 opacity-100",
          )}
        />
      </button>
      {/* Indented under the header, so the rows read as its contents rather
          than as the rows around it having multiplied. */}
      {body ? <div className="ml-[10px] border-border/50 border-l pl-2">{body}</div> : null}
    </div>
  );
});
