/**
 * "Open" on a subagent's `task` row: the subagent runs in a thread of its own
 * (core/nativeSubagents.ts), and this opens it — its whole transcript, where
 * the row only keeps a short log.
 */
import type { EnvironmentId } from "@loop/contracts";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon } from "lucide-react";

import { clientThreadIdFor } from "../../loop/handlers/dispatch";

/** The child thread a `task` row names, when the agent's subagent has one. */
export function subagentThreadOf(args: Record<string, unknown>): string | undefined {
  return typeof args.threadId === "string" && args.threadId !== "" ? args.threadId : undefined;
}

export function SubagentThreadLink({
  environmentId,
  threadId,
}: {
  environmentId: EnvironmentId;
  /** oren's id for the subagent's thread. */
  threadId: string;
}) {
  return (
    <Link
      aria-label="Open the subagent's thread"
      className="flex h-5 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-[11px] text-muted-foreground/80 outline-hidden transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      // The row itself toggles its output; opening the thread must not.
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      params={{ environmentId, threadId: clientThreadIdFor(threadId) }}
      title="Open the subagent's thread"
      to="/$environmentId/$threadId"
    >
      Open
      <ArrowUpRightIcon aria-hidden className="size-3" />
    </Link>
  );
}
