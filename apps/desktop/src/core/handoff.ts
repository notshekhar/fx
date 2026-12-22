/**
 * The handoff: what an agent session that missed part of a thread is told
 * ahead of the person's next message — t3code's context handoff, on oren's
 * transcript.
 *
 * A thread can switch agents between turns, and each agent keeps its own
 * session (store/agentSessions.ts). So a session can miss turns two ways:
 *
 * - it never saw the thread (a new agent here, a branch, or its old session
 *   could not be resumed): it gets the whole conversation — "full";
 * - it saw the thread up to some message, then another agent answered: it
 *   gets only what came after — "delta".
 *
 * Either starts at the thread's last compaction, whose summary stands in for
 * everything before it, and keeps the newest messages that fit the cap.
 */
import type { CompactionPart, HandoffData, TranscriptMessage } from "@oren/transcript";

import { conversationLine } from "./conversation.js";

/**
 * t3code's default (T3CODE_CONTEXT_HANDOFF_TOKEN_CAP): a long stretch of
 * chat, yet small next to any agent's context window.
 */
export const HANDOFF_TOKEN_CAP = 16_000;

/** The usual rough ratio for English text. */
const CHARS_PER_TOKEN = 4;

/** A summary may take up to this share of the cap; the messages after it matter more. */
const SUMMARY_SHARE = 0.25;

export interface HandoffInput {
  readonly threadId: string;
  /** The thread before the message being sent, oldest first. */
  readonly history: readonly TranscriptMessage[];
  /** The last message the agent's session saw; null when it saw none of the thread. */
  readonly seenId: string | null;
  readonly tokenCap?: number;
}

type HandoffKind = HandoffData["kind"];

/** What to put ahead of the next prompt, and what it covered — the transcript's handoff row. */
export interface Handoff extends Omit<HandoffData, "to"> {
  readonly text: string;
}

interface MissedStretch {
  readonly kind: HandoffKind;
  readonly summary?: string;
  readonly messages: readonly TranscriptMessage[];
}

const HEADERS: Record<HandoffKind, string> = {
  full:
    "This thread's conversation so far is below. Your session hasn't seen it: another agent answered here, " +
    "or your earlier session couldn't be resumed. Treat it as what has been said, then answer the message after it.",
  delta:
    "Another agent answered in this thread since your last turn. What was said since then is below. " +
    "Treat it as part of the conversation, then answer the message after it.",
};

/** What the session missed, ready to send; undefined when it missed nothing. */
export function handoffFor(input: HandoffInput): Handoff | undefined {
  const missed = missedStretch(input.history, input.seenId);
  if (!missed) return undefined;
  const charCap = (input.tokenCap ?? HANDOFF_TOKEN_CAP) * CHARS_PER_TOKEN;
  const summary = missed.summary ? clip(missed.summary, Math.floor(charCap * SUMMARY_SHARE)) : undefined;
  const lines = missed.messages.flatMap((message) => conversationLine(message) ?? []);
  // All it missed is something no agent is told, like a command run with `!`.
  if (lines.length === 0 && summary === undefined) return undefined;
  const { kept, omitted } = newestThatFit(lines, charCap - (summary?.length ?? 0));
  const text = [
    HEADERS[missed.kind],
    "",
    "<earlier-conversation>",
    ...(summary ? [`Summary of the conversation before this point:\n${summary}`, ""] : []),
    ...(omitted > 0 ? [`(${omitted} earlier messages are left out: thread_read with thread_id ${input.threadId} and \`last\` shows them.)`, ""] : []),
    kept.join("\n\n"),
    "</earlier-conversation>",
  ].join("\n");
  return { text, kind: missed.kind, from: agentsOf(missed.messages), messages: kept.length, omitted, summary: summary !== undefined };
}

/** The agents that answered these messages, oldest first, each once. */
function agentsOf(messages: readonly TranscriptMessage[]): string[] {
  const agents = messages.flatMap((message) => (message.role === "assistant" && message.metadata.agent ? [message.metadata.agent] : []));
  return [...new Set(agents)];
}

/** What the session missed, from the last compaction or the last message it saw, whichever is later. */
function missedStretch(history: readonly TranscriptMessage[], seenId: string | null): MissedStretch | undefined {
  const seenAt = seenId === null ? -1 : history.findIndex((message) => message.id === seenId);
  const kind: HandoffKind = seenAt === -1 ? "full" : "delta";
  let start = seenAt + 1;
  const compaction = lastCompaction(history);
  const summary = compaction && compaction.at >= start ? compaction.summary : undefined;
  if (summary !== undefined) start = compaction!.at + 1;
  const messages = history.slice(start);
  if (messages.length === 0 && summary === undefined) return undefined;
  return { kind, messages, ...(summary !== undefined ? { summary } : {}) };
}

/** The last finished compaction with a summary, and the index of the message that holds it. */
function lastCompaction(history: readonly TranscriptMessage[]): { at: number; summary: string } | undefined {
  for (let at = history.length - 1; at >= 0; at--) {
    const part = history[at]!.parts.findLast(
      (candidate): candidate is CompactionPart => candidate.type === "data-compaction" && !candidate.data.running && !!candidate.data.summary?.trim(),
    );
    if (part) return { at, summary: part.data.summary!.trim() };
  }
  return undefined;
}

/**
 * The newest lines whose text fits `charCap`, oldest first. When even the
 * newest doesn't fit, its end is kept: the latest words matter most.
 */
function newestThatFit(lines: readonly string[], charCap: number): { kept: string[]; omitted: number } {
  const kept: string[] = [];
  let room = charCap;
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at]!;
    if (line.length <= room) {
      kept.unshift(line);
      room -= line.length + 2;
      continue;
    }
    if (kept.length === 0 && room > 1) {
      kept.unshift(`…${line.slice(line.length - (room - 1))}`);
      return { kept, omitted: at };
    }
    return { kept, omitted: at + 1 };
  }
  return { kept, omitted: 0 };
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
