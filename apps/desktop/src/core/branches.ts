/**
 * Branching a thread from any message, and what the renderer's fork controls
 * read (`session.fork`, `session.branches` — loop's protocol).
 *
 * A branch is a child thread with the conversation copied up to the chosen
 * message. Its agent starts a fresh session, and the branch's first prompt
 * carries the copied conversation as context: that works with every agent,
 * where ACP's `session/fork` only forks at the end of a session.
 */
import { randomUUID } from "node:crypto";

import type { TranscriptMessage, TranscriptPart } from "@fx/transcript";

import type { SessionRow, Store, StoredMessage } from "../store/index.js";

export type ForkPosition = "at" | "before";

/** A prompt and the last message of the turn it started (loop's `BranchPrompt`). */
export interface BranchPrompt {
  readonly id: string;
  readonly endId: string;
  readonly versions: readonly { readonly entryId: string; readonly leafId: string; readonly text: string }[];
}

export interface SessionBranches {
  readonly prompts: readonly BranchPrompt[];
  readonly forks: readonly { readonly sessionId: string; readonly label: string; readonly promptId: string | null; readonly updatedAt: number }[];
  readonly forkedFrom: { readonly sessionId: string; readonly title: string } | null;
}

export interface ForkResult {
  readonly sessionId: string;
  readonly cwd: string;
  /** The prompt forked before, for the composer to offer again. */
  readonly text?: string;
}

type Message = StoredMessage<TranscriptMessage>;

export function threadTitle(row: SessionRow): string {
  return row.name ?? row.firstUserMessage?.slice(0, 80) ?? "Untitled thread";
}

function textOf(message: Message): string {
  return message.body.parts
    .filter((part): part is Extract<TranscriptPart, { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
}

function toolNamesOf(message: Message): string[] {
  const names = message.body.parts.flatMap((part) => ("toolName" in part ? [part.toolName] : []));
  return [...new Set(names)];
}

/** Each prompt with the end of its turn: the last message before the next prompt. */
export function promptsOf(messages: readonly Message[]): BranchPrompt[] {
  const prompts: BranchPrompt[] = [];
  for (const [index, message] of messages.entries()) {
    if (message.role !== "user") continue;
    const next = messages.findIndex((later, at) => at > index && later.role === "user");
    const end = messages[(next === -1 ? messages.length : next) - 1]!;
    prompts.push({ id: message.id, endId: end.id, versions: [{ entryId: message.id, leafId: end.id, text: textOf(message) }] });
  }
  return prompts;
}

/**
 * The conversation as plain text for a fresh agent session: what was said,
 * and which tools each reply used (their output is too long to carry).
 */
export function conversationText(messages: readonly Message[]): string {
  const lines = messages.flatMap((message) => {
    if (message.role === "user") return [`User: ${textOf(message)}`];
    if (message.role !== "assistant") return [];
    const tools = toolNamesOf(message);
    const used = tools.length > 0 ? `\n[used: ${tools.join(", ")}]` : "";
    return [`Assistant: ${textOf(message)}${used}`];
  });
  return lines.join("\n\n");
}

export function branchSeed(messages: readonly Message[]): string {
  return [
    "This thread is a branch of an earlier conversation, copied below. Treat it as what has been said so far,",
    "then answer the message after it.",
    "",
    "<earlier-conversation>",
    conversationText(messages),
    "</earlier-conversation>",
  ].join("\n");
}

/** Where to cut: through `entryId` ("at"), or just before it ("before"). */
function cutAt(messages: readonly Message[], entryId: string, position: ForkPosition): number {
  const index = messages.findIndex((message) => message.id === entryId);
  if (index === -1) throw new Error(`no message ${entryId} in this thread`);
  return position === "at" ? index + 1 : index;
}

/** The prompt whose turn holds `index` — what the fork menu groups forks under. */
function promptAt(messages: readonly Message[], index: number): string | null {
  for (let at = Math.min(index, messages.length - 1); at >= 0; at--) {
    if (messages[at]!.role === "user") return messages[at]!.id;
  }
  return null;
}

export function forkThread(store: Store, sessionId: string, entryId: string, position: ForkPosition): ForkResult {
  const source = store.sessions.get(sessionId);
  if (!source) throw new Error(`Unknown sessionId: ${sessionId}`);
  const messages = store.messages.list<TranscriptMessage>(sessionId);
  const cut = cutAt(messages, entryId, position);
  const kept = messages.slice(0, cut);
  const id = randomUUID();
  store.sessions.create({
    id,
    cwd: source.cwd,
    provider: source.lastProvider ?? source.provider,
    model: source.lastModel ?? source.model,
    parentId: sessionId,
    kind: "branch",
    branchedFrom: promptAt(messages, position === "at" ? cut - 1 : cut) ?? entryId,
    name: `Branch of ${threadTitle(source)}`,
    ...(kept.length > 0 ? { seed: branchSeed(kept) } : {}),
  });
  for (const message of kept) store.messages.save(id, message);
  if (source.choices) store.sessions.setChoices(id, source.choices);
  const forkedPrompt = position === "before" ? messages[cut] : undefined;
  const text = forkedPrompt?.role === "user" ? textOf(forkedPrompt) : "";
  return { sessionId: id, cwd: source.cwd, ...(text ? { text } : {}) };
}

export function branchesOf(store: Store, sessionId: string): SessionBranches {
  const row = store.sessions.get(sessionId);
  if (!row) throw new Error(`Unknown sessionId: ${sessionId}`);
  const parent = row.kind === "branch" && row.parentId ? store.sessions.get(row.parentId) : null;
  return {
    prompts: promptsOf(store.messages.list<TranscriptMessage>(sessionId)),
    forks: store.sessions
      .children(sessionId)
      .filter((child) => child.kind === "branch" && child.archivedAt === null)
      .map((child) => ({ sessionId: child.id, label: threadTitle(child), promptId: child.branchedFrom, updatedAt: child.updatedAt })),
    forkedFrom: parent ? { sessionId: parent.id, title: threadTitle(parent) } : null,
  };
}
