/**
 * Taking a message back: stopped before the agent answered it, a message
 * leaves the thread and returns to the input, as in Claude Code's terminal.
 *
 * oren does it on its own transcript, so it is the same with every agent. ACP
 * has no way to remove a message from the agent's session: an agent that was
 * already prompted remembers it, as stopped.
 */
import type { TranscriptMessage } from "@oren/transcript";

import type { Store } from "../store/index.js";
import type { LiveSessions } from "./live.js";

export interface TakeBackDeps {
  readonly store: Store;
  readonly live: LiveSessions;
}

/** What a reply may hold and still not be an answer: thinking, oren's own row about the handoff, a command the person ran. */
const NOT_AN_ANSWER = new Set<string>(["reasoning", "data-handoff", "data-terminal"]);

/** The person's message the thread ends on, when nothing has answered it yet. */
export function unansweredMessage(messages: readonly TranscriptMessage[]): TranscriptMessage | undefined {
  const last = messages.at(-1);
  if (last?.role === "user") return isOwnMessage(last) ? last : undefined;
  if (!last?.parts.every((part) => NOT_AN_ANSWER.has(part.type))) return undefined;
  const prompt = messages.at(-2);
  return prompt?.role === "user" && isOwnMessage(prompt) ? prompt : undefined;
}

/** Typed by the person, not sent here by another thread. */
function isOwnMessage(message: TranscriptMessage): boolean {
  return message.parts.every((part) => part.type !== "data-team");
}

/** Takes the message, and the empty reply to it, out of the thread. */
export function removeMessage({ store, live }: TakeBackDeps, sessionId: string, messageId: string): void {
  const { transcript } = live.get(sessionId);
  const cut = transcript.messages.findIndex((message) => message.id === messageId);
  if (cut === -1) return;
  const removed = transcript.messages.slice(cut).map((message) => message.id);
  const messages = transcript.messages.slice(0, cut);
  store.messages.delete(sessionId, removed);
  store.agentSessions.moveSeen(sessionId, removed, messages.at(-1)?.id ?? null);
  live.replace(sessionId, { ...transcript, messages });
  live.status(sessionId, "updated");
}
