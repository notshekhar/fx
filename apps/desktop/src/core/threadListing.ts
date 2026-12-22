/**
 * Threads as oren's `thread_list` tool shows them: every active thread in a
 * folder (the caller's own by default), or only the caller's subthreads.
 *
 * Read from the store, never through the live sessions: a folder can hold
 * hundreds of threads, and listing them must not load each into memory.
 */
import type { TranscriptMessage } from "@oren/transcript";

import type { SessionRow, Store, ThreadKind } from "../store/index.js";
import { modelId } from "./agentOptions.js";
import { threadTitle } from "./branches.js";
import { threadChoices } from "./choices.js";
import { conversationText } from "./conversation.js";
import { projectFolder } from "./projectFolder.js";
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

export interface ThreadScope {
  /** A folder other than the caller's, however its path is spelled. */
  readonly cwd?: string;
  /** Only the caller's own subthreads. */
  readonly subthreads?: boolean;
}

/** The threads a list starts from: the active threads in a folder, or `callerId`'s subthreads. */
export function listableThreads(store: Store, callerId: string, scope: ThreadScope = {}): SessionRow[] {
  if (scope.subthreads) return store.sessions.children(callerId).filter((child) => child.kind === "subthread");
  const cwd = scope.cwd ?? store.sessions.get(callerId)?.cwd;
  if (cwd === undefined) return [];
  // oren holds a folder under one spelling; `~/x` and `~/x/` must find the same threads.
  return store.sessions.list({ cwd: projectFolder(store.sessions, cwd) });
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
  return conversationText(store.messages.list<TranscriptMessage>(sessionId).map((message) => message.body));
}
