/**
 * What a subagent's thread shows where the input would be.
 *
 * The agent in the parent thread runs its subagents (core/nativeSubagents.ts):
 * the adapter refuses prompts to a child session, so there is nothing to
 * type here. The bar says so, says whether it is still working, and stops it
 * — t3code's read-only subagent bar.
 */
import { SquareIcon, WorkflowIcon } from "lucide-react";

import { Spinner } from "../ui/spinner";

export function SubagentBar({ running, onStop }: { running: boolean; onStop: () => void }) {
  return (
    <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-border/60 bg-muted/30 py-1.5 ps-3.5 pe-1.5 text-[13px]">
      <WorkflowIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        A subagent — the agent in the parent thread runs it, so it takes no messages.
      </span>
      {running ? (
        <>
          <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground/80 text-xs">
            <Spinner className="size-3.5" />
            Working
          </span>
          <button
            className="flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-muted-foreground text-xs outline-hidden transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            onClick={onStop}
            type="button"
          >
            <SquareIcon aria-hidden className="size-3 fill-current" />
            Stop
          </button>
        </>
      ) : (
        <span className="shrink-0 pe-2 text-muted-foreground/70 text-xs">Done</span>
      )}
    </div>
  );
}
