/**
 * Subthreads: child threads an agent starts through fx's MCP tools to hand
 * work to another agent (or another copy of itself), like Delta's.
 *
 * A child always belongs to the thread that started it (`parent_id`). It
 * opens with its brief drawn as the parent's card, runs on its own, and when
 * a turn of it ends the parent hears: a "Thread update" message with the
 * child's last reply goes through the parent's normal queue — steered into a
 * running turn when the agent can take it, run as its next turn otherwise.
 */
import { randomUUID } from "node:crypto";

import type { TranscriptMessage, TranscriptPart } from "@fx/transcript";

import type { SessionRow, Store } from "../store/index.js";
import { modelId, splitModelId } from "./agentOptions.js";
import { threadTitle } from "./branches.js";
import { saveThreadChoices, threadChoices } from "./choices.js";
import { choicesOf, effortOf, subthreadChoice, type SubthreadPick } from "./subthreadChoices.js";
import type { LiveSessions } from "./live.js";
import type { SendParams } from "./turns.js";

/** What subthreads need of the turn runner — the seam a test fakes. */
export interface TurnStarter {
  start(params: SendParams): void;
  running(sessionId: string): boolean;
  cancel(sessionId: string): Promise<void>;
}

export interface SubthreadDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly turns: TurnStarter;
  readonly now?: () => number;
}

export interface StartSubthread extends SubthreadPick {
  readonly prompt: string;
  readonly title?: string;
}

export interface SubthreadView {
  readonly threadId: string;
  readonly title: string;
  readonly status: "running" | "idle";
  readonly agent: string;
  /** The effort it runs at, when one was picked. */
  readonly effort?: string;
  /** Its latest reply, so far when it is still running. */
  readonly lastReply: string;
}

const effortField = (effort: string | undefined) => (effort ? { effort } : {});

/** Long replies are cut for the parent's card; `thread_read` gives the whole thing. */
const NOTICE_REPLY_LIMIT = 4000;

/** A message's reply text, when it is the agent's. */
export function replyText(message: TranscriptMessage | undefined): string {
  if (!message || message.role !== "assistant") return "";
  return message.parts
    .filter((part): part is Extract<TranscriptPart, { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
}

export class Subthreads {
  readonly #deps: SubthreadDeps;
  readonly #now: () => number;
  /**
   * Children the parent is waiting on: started or sent to by the parent. A
   * turn you run in a subthread yourself doesn't report back.
   */
  readonly #awaited = new Set<string>();
  #mailId = 0;

  constructor(deps: SubthreadDeps) {
    this.#deps = deps;
    this.#now = deps.now ?? Date.now;
  }

  start(parentId: string, input: StartSubthread): SubthreadView {
    const parent = this.#row(parentId);
    const choice = subthreadChoice(this.#deps.store, parent, input);
    const { agentId, model: agentModel } = splitModelId(choice.model);
    const id = randomUUID();
    const title = input.title?.trim() || input.prompt.trim().split("\n")[0]!.slice(0, 80);
    this.#deps.store.sessions.create({ id, cwd: parent.cwd, provider: agentId, model: agentModel, parentId, kind: "subthread", name: title });
    saveThreadChoices(this.#deps.store.sessions, id, choicesOf(choice));
    this.#deps.live.status(id, "created");
    this.#awaited.add(id);
    this.#deps.turns.start({
      sessionId: id,
      input: input.prompt,
      model: choice.model,
      ...(choice.effort ? { thinking: choice.effort } : {}),
      team: { kind: "spawn", from: { id: parent.id, title: threadTitle(parent) }, title },
    });
    return this.view(parentId, id);
  }

  /** A follow-up for a child, from its parent: drawn in the child as the parent's mail. */
  send(parentId: string, threadId: string, text: string): SubthreadView {
    const parent = this.#row(parentId);
    this.#child(parentId, threadId);
    this.#awaited.add(threadId);
    this.#deps.turns.start({ sessionId: threadId, input: text, team: this.#mail(parent, "message", text) });
    return this.view(parentId, threadId);
  }

  /**
   * A message from a subthread up to the thread that started it — a
   * question, progress, a partial result. Drawn in the parent as the child's
   * mail and run through the parent's queue, like the report a finished turn
   * sends. Returns the parent, as the child sees it.
   */
  messageParent(childId: string, text: string): SubthreadView {
    const child = this.#row(childId);
    if (child.kind !== "subthread" || !child.parentId) throw new Error("only a subthread can message the thread that started it");
    const parent = this.#row(child.parentId);
    if (parent.archivedAt !== null) throw new Error("the thread that started you is archived");
    const prompt = `Subthread "${threadTitle(child)}" (thread_id ${child.id}) sent you a message:\n\n${text}`;
    this.#deps.turns.start({ sessionId: parent.id, input: prompt, team: this.#mail(child, "message", text) });
    return this.#describe(parent);
  }

  view(parentId: string, threadId: string): SubthreadView {
    return this.#describe(this.#child(parentId, threadId));
  }

  #describe(thread: SessionRow): SubthreadView {
    const messages = this.#deps.live.get(thread.id).transcript.messages as readonly TranscriptMessage[];
    return {
      threadId: thread.id,
      title: threadTitle(thread),
      status: this.#deps.turns.running(thread.id) ? "running" : "idle",
      agent: modelId(thread.lastProvider ?? thread.provider, thread.lastModel ?? thread.model),
      ...effortField(effortOf(threadChoices(thread))),
      lastReply: replyText(messages.at(-1)),
    };
  }

  async stop(parentId: string, threadId: string): Promise<SubthreadView> {
    this.#child(parentId, threadId);
    // Stopped on the parent's word: it doesn't need to hear back.
    this.#awaited.delete(threadId);
    await this.#deps.turns.cancel(threadId);
    return this.view(parentId, threadId);
  }

  /**
   * A turn ended somewhere: when it was a subthread's and the subthread is
   * now idle, its parent hears with the reply. Checked after the current
   * tick, so a held follow-up that starts the next turn right away doesn't
   * produce a notice for a child that is still busy.
   */
  turnEnded(sessionId: string): void {
    if (!this.#awaited.has(sessionId)) return;
    setImmediate(() => {
      if (!this.#awaited.has(sessionId) || this.#deps.turns.running(sessionId)) return;
      this.#awaited.delete(sessionId);
      const child = this.#deps.store.sessions.get(sessionId);
      if (!child?.parentId) return;
      const parent = this.#deps.store.sessions.get(child.parentId);
      if (!parent || parent.archivedAt !== null) return;
      this.#notifyParent(parent, child);
    });
  }

  #notifyParent(parent: SessionRow, child: SessionRow): void {
    const view = this.view(parent.id, child.id);
    const reply = view.lastReply.length > NOTICE_REPLY_LIMIT ? `${view.lastReply.slice(0, NOTICE_REPLY_LIMIT)}…` : view.lastReply;
    const said = reply || "It ended without a reply.";
    // The agent needs the thread id to answer; the card already says who it's from.
    const prompt = `Subthread "${view.title}" (thread_id ${child.id}) finished its turn.\n\n${reply ? `Its reply:\n\n${reply}` : said}`;
    this.#deps.turns.start({ sessionId: parent.id, input: prompt, team: this.#mail(child, "report", said) });
  }

  #mail(from: SessionRow, kind: "message" | "report", text: string) {
    const ref = { id: from.id, title: threadTitle(from) };
    return { kind: "mail", mail: [{ id: ++this.#mailId, from: ref, kind, text, ts: this.#now() }] };
  }

  #row(sessionId: string): SessionRow {
    const row = this.#deps.store.sessions.get(sessionId);
    if (!row) throw new Error(`Unknown sessionId: ${sessionId}`);
    return row;
  }

  /** Only a thread's own children are its to drive. */
  #child(parentId: string, threadId: string): SessionRow {
    const child = this.#deps.store.sessions.get(threadId);
    if (!child || child.parentId !== parentId) throw new Error(`thread ${threadId} is not a subthread of this thread`);
    return child;
  }
}
