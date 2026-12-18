/**
 * Threads as fx's `thread_list` tool shows them: the calling thread's
 * subthreads, or every active thread in a folder.
 *
 * Read from the store, never through the live sessions: a folder can hold
 * hundreds of threads, and listing them must not load each into memory.
 */
import type { TranscriptMessage } from "@fx/transcript";

import type { SessionRow, Store, ThreadKind } from "../store/index.js";
import { modelId } from "./agentOptions.js";
import { conversationText, threadTitle } from "./branches.js";
import { threadChoices } from "./choices.js";
import { effortOf } from "./subthreadChoices.js";

export interface ThreadListing {
  readonly threadId: string;
  readonly title: string;
  /** "thread" for a top-level one. */
  readonly kind: ThreadKind | "thread";
  readonly parentId: string | null;
  readonly status: "running" | "idle";
  readonly agent: string;
  readonly effort?: string;
  readonly updatedAt: number;
}

/** The threads a list starts from: `parentId`'s subthreads, or the active threads in `cwd`. */
export function listableThreads(store: Store, parentId: string, cwd?: string): SessionRow[] {
  if (cwd !== undefined) return store.sessions.list({ cwd });
  return store.sessions.children(parentId).filter((child) => child.kind === "subthread");
}

export function threadListing(row: SessionRow, running: (sessionId: string) => boolean): ThreadListing {
  const effort = effortOf(threadChoices(row));
  return {
    threadId: row.id,
    title: threadTitle(row),
    kind: row.kind ?? "thread",
    parentId: row.parentId,
    status: running(row.id) ? "running" : "idle",
    agent: modelId(row.lastProvider ?? row.provider, row.lastModel ?? row.model),
    ...(effort ? { effort } : {}),
    updatedAt: row.updatedAt,
  };
}

/** What a thread said, as text a search reads: its saved conversation. */
export function threadConversation(store: Store, sessionId: string): string {
  return conversationText(store.messages.list<TranscriptMessage>(sessionId));
}
