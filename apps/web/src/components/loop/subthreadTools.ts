/**
 * oren's subthread tools, as the transcript sees them.
 *
 * The agent calls them on oren's own MCP server, so they arrive namespaced as
 * `oren__thread_start` and so on (apps/desktop/src/mcp/tools/threads.ts). Each
 * answers with the thread as JSON — a subthread, or any other thread the agent
 * read or messaged — and its `threadId` is what lets the transcript open it.
 */
import { isRecord, parsedToolOutput } from "./orenToolOutput";

/** oren's MCP server is `oren`, so its tools arrive as `oren__<tool>`. */
export const SUBTHREAD_START_TOOL = "oren__thread_start";
export const SUBTHREAD_SEND_TOOL = "oren__thread_send";
export const SUBTHREAD_READ_TOOL = "oren__thread_read";
export const SUBTHREAD_STOP_TOOL = "oren__thread_stop";
export const SUBTHREAD_LIST_TOOL = "oren__thread_list";
/** Called in a subthread: a message up to the thread that started it. */
export const MESSAGE_PARENT_TOOL = "oren__thread_message_parent";

const SUBTHREAD_TOOLS: ReadonlySet<string> = new Set([
  SUBTHREAD_START_TOOL,
  SUBTHREAD_SEND_TOOL,
  SUBTHREAD_READ_TOOL,
  SUBTHREAD_STOP_TOOL,
  SUBTHREAD_LIST_TOOL,
  MESSAGE_PARENT_TOOL,
]);

/** Whether a call is one of the subthread tools, drawn with the subthread chip. */
export function isSubthreadTool(toolName: string): boolean {
  return SUBTHREAD_TOOLS.has(toolName);
}

export interface StartedSubthread {
  readonly threadId: string;
  readonly title: string;
  readonly agent?: string;
  /** The effort it runs at, when one was picked. */
  readonly effort?: string;
  /** Its latest reply, when the answer carried one (thread_read, thread_send). */
  readonly lastReply?: string;
}

function subthreadFrom(value: unknown): StartedSubthread | null {
  if (!isRecord(value) || typeof value.threadId !== "string" || value.threadId === "") return null;
  const reply = typeof value.lastReply === "string" ? value.lastReply.trim() : "";
  return {
    threadId: value.threadId,
    title: typeof value.title === "string" && value.title.trim() ? value.title : "Subthread",
    ...(typeof value.agent === "string" && value.agent ? { agent: value.agent } : {}),
    ...(typeof value.effort === "string" && value.effort ? { effort: value.effort } : {}),
    ...(reply ? { lastReply: reply } : {}),
  };
}

/** The subthread a finished start/send/read/stop call answered with, or null when it did not say. */
export function startedSubthreadOf(output: string | undefined): StartedSubthread | null {
  return subthreadFrom(parsedToolOutput(output));
}

/** The threads a finished `thread_list` call listed; null when its answer is not a list. */
export function listedSubthreadsOf(output: string | undefined): { threads: StartedSubthread[]; total: number } | null {
  const value = parsedToolOutput(output);
  if (!isRecord(value) || !Array.isArray(value.threads)) return null;
  const threads = value.threads.map(subthreadFrom).filter((thread): thread is StartedSubthread => thread !== null);
  return { threads, total: typeof value.total === "number" ? value.total : threads.length };
}

/** A model id as a chip shows it: `codex-cli/gpt-6-luna` → `gpt-6-luna`; the thread's agent is already implied. */
export function modelLabel(modelId: string): string {
  return modelId.slice(modelId.indexOf("/") + 1);
}
