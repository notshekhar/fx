/**
 * fx's subthread tools in the transcript, drawn around one chip that opens
 * the thread and shows whether it is still working. No tool line: the chip
 * is the news.
 *
 * - `thread_start`: the chip alone.
 * - `thread_send` / `thread_message_parent`: the chip, and the message quoted under it.
 * - `thread_read` / `thread_stop`: the chip, and the reply it read quoted under it.
 * - `thread_list`: the chips of the threads it found.
 *
 * The child's own header links back (ForkCrumb), so the two are always one
 * click apart.
 */
import type { EnvironmentId, ThreadId } from "@loop/contracts";
import { scopeThreadRef } from "@loop/runtime/environment";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { memo, useMemo } from "react";

import { cn } from "../../lib/utils";
import { clientThreadIdFor } from "../../loop/handlers/dispatch";
import { useThreadShell } from "../../state/entities";
import { ChipDetail, ChipList, FX_CHIP_CLASS, hasListFilter, LISTED_CHIPS, PendingOrFailed, Quote, stringArg, type ToolVerbs } from "./fxToolParts";
import type { LoopToolEntry } from "./loopEntry";
import {
  listedSubthreadsOf,
  MESSAGE_PARENT_TOOL,
  modelLabel,
  startedSubthreadOf,
  SUBTHREAD_LIST_TOOL,
  SUBTHREAD_READ_TOOL,
  SUBTHREAD_SEND_TOOL,
  SUBTHREAD_START_TOOL,
  SUBTHREAD_STOP_TOOL,
  type StartedSubthread,
} from "./subthreadTools";

const VERBS: Readonly<Record<string, ToolVerbs>> = {
  [SUBTHREAD_START_TOOL]: { running: "Starting subthread", failed: "Couldn't start subthread" },
  [SUBTHREAD_SEND_TOOL]: { running: "Messaging subthread", failed: "Couldn't message subthread" },
  [SUBTHREAD_READ_TOOL]: { running: "Reading subthread", failed: "Couldn't read subthread" },
  [SUBTHREAD_STOP_TOOL]: { running: "Stopping subthread", failed: "Couldn't stop subthread" },
  [SUBTHREAD_LIST_TOOL]: { running: "Listing threads", failed: "Couldn't list threads" },
  [MESSAGE_PARENT_TOOL]: { running: "Messaging the main thread", failed: "Couldn't message the main thread" },
};
const UNKNOWN_VERBS: ToolVerbs = { running: "Working", failed: "Couldn't" };

/** Calls whose quote is the message they sent; the rest quote the reply they read. */
const SENDS_MESSAGE: ReadonlySet<string> = new Set([SUBTHREAD_SEND_TOOL, MESSAGE_PARENT_TOOL]);

/** The thread, opening it: its live state, its title, the agent it runs on. */
function ThreadChip({ environmentId, thread }: { environmentId: EnvironmentId; thread: StartedSubthread }) {
  const threadId = clientThreadIdFor(thread.threadId) as ThreadId;
  const ref = useMemo(() => scopeThreadRef(environmentId, threadId), [environmentId, threadId]);
  const shell = useThreadShell(ref);
  const running = shell?.session?.status === "running" || shell?.session?.status === "starting";
  const title = shell?.title ?? thread.title;
  return (
    <Link aria-label={`Open ${title}`} className={FX_CHIP_CLASS} params={{ environmentId, threadId }} to="/$environmentId/$threadId">
      <span
        aria-label={running ? "Working" : "Idle"}
        className={cn("size-1.5 shrink-0 rounded-full", running ? "animate-status-pulse bg-info" : "bg-muted-foreground/40")}
        role="img"
      />
      <span className="min-w-0 truncate font-medium text-foreground/85">{title}</span>
      {thread.agent ? <ChipDetail>{[modelLabel(thread.agent), thread.effort].filter(Boolean).join(" · ")}</ChipDetail> : null}
      <ChevronRightIcon
        aria-hidden
        className="size-3.5 shrink-0 text-muted-foreground/50 transition-colors group-hover/fxchip:text-foreground"
      />
    </Link>
  );
}

/** thread_list lists the caller's subthreads, or a folder's threads with `cwd`. */
function emptyThreadsText(args: Record<string, unknown>): string {
  if (hasListFilter(args)) return "No threads matched";
  return stringArg(args, "cwd") ? "No threads in this folder" : "No subthreads yet";
}

function ListedThreads({ environmentId, tool }: { environmentId: EnvironmentId; tool: LoopToolEntry }) {
  const listed = listedSubthreadsOf(tool.output);
  if (!listed) return null;
  return (
    <ChipList empty={emptyThreadsText(tool.args)} total={listed.total}>
      {listed.threads.slice(0, LISTED_CHIPS).map((thread) => (
        <ThreadChip environmentId={environmentId} key={thread.threadId} thread={thread} />
      ))}
    </ChipList>
  );
}

function OneThread({ environmentId, tool }: { environmentId: EnvironmentId; tool: LoopToolEntry }) {
  const thread = startedSubthreadOf(tool.output);
  if (!thread) return null;
  const quote = SENDS_MESSAGE.has(tool.name)
    ? stringArg(tool.args, "message")
    : tool.name === SUBTHREAD_START_TOOL
      ? ""
      : (thread.lastReply ?? "");
  return (
    <div className="py-0.5">
      <ThreadChip environmentId={environmentId} thread={thread} />
      {quote ? <Quote text={quote} /> : null}
    </div>
  );
}

export const SubthreadToolRow = memo(function SubthreadToolRow({
  tool,
  environmentId,
}: {
  tool: LoopToolEntry;
  /** The machine the parent is on — the child runs beside it. */
  environmentId: EnvironmentId | undefined;
}) {
  if (tool.isPartial || tool.isError) {
    return (
      <PendingOrFailed
        error={tool.output}
        failed={tool.isError && !tool.isPartial}
        subject={stringArg(tool.args, "title") || stringArg(tool.args, "message")}
        verbs={VERBS[tool.name] ?? UNKNOWN_VERBS}
      />
    );
  }
  if (!environmentId) return null;
  if (tool.name === SUBTHREAD_LIST_TOOL) return <ListedThreads environmentId={environmentId} tool={tool} />;
  return <OneThread environmentId={environmentId} tool={tool} />;
});
