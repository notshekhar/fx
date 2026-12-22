/**
 * A thread's conversation as plain text: what an agent that didn't see it
 * reads (a handoff, `thread_read`), and what a thread search greps.
 *
 * Text only, plus the names of the tools each reply used — tool output is
 * far too long to carry.
 */
import type { TranscriptMessage, TranscriptPart } from "@oren/transcript";

/** What a message says: its text parts, joined. */
export function messageText(message: TranscriptMessage): string {
  return message.parts
    .filter((part): part is Extract<TranscriptPart, { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
}

function toolNamesOf(message: TranscriptMessage): string[] {
  const names = message.parts.flatMap((part) => ("toolName" in part ? [part.toolName] : []));
  return [...new Set(names)];
}

/** One message as a line of the conversation; null for one that isn't the person's or the agent's. */
export function conversationLine(message: TranscriptMessage): string | null {
  if (message.role === "user") return `User: ${messageText(message)}`;
  if (message.role !== "assistant") return null;
  const tools = toolNamesOf(message);
  const used = tools.length > 0 ? `\n[used: ${tools.join(", ")}]` : "";
  return `Assistant: ${messageText(message)}${used}`;
}

export function conversationText(messages: readonly TranscriptMessage[]): string {
  return messages.flatMap((message) => conversationLine(message) ?? []).join("\n\n");
}
