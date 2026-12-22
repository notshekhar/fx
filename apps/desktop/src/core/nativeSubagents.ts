/**
 * The agents' own subagents — Claude's Agent tool, Codex's spawn_agent — as
 * oren child threads.
 *
 * oren tells adapters it takes ACP's `subagents` (connection.ts). Then each
 * subagent runs in a child session of its own: the parent session announces
 * it with `subagent_update` (title, agent type, running → idle), the prompt
 * and the report travel as `session_message`, and everything the subagent
 * does streams under the child's session id (measured with claude-agent-acp
 * 0.118.1 and codex-acp 2.16.1, 2026-12-20). Without the capability Codex
 * hides its subagents entirely and Claude streams their text into the
 * parent's reply.
 *
 * A child becomes a read-only `subagent` thread under its parent, holding its
 * whole transcript. The parent shows each run as a `task` row: its nested log
 * mirrors the child's steps, its result is the child's report, and it links
 * to the child thread (t3code's model: a subagent is a thread you can open).
 */
import { randomUUID } from "node:crypto";

import type { ContentBlock, PromptResponse, SessionUpdate } from "@agentclientprotocol/sdk";
import type { TranscriptEvent, TranscriptMessage } from "@oren/transcript";

import type { SessionRow, Store } from "../store/index.js";
import { threadTitle } from "./branches.js";
import type { SessionChannel } from "./channel.js";
import type { LiveSessions } from "./live.js";
import { replyText } from "./subthreads.js";

type SubagentUpdate = Extract<SessionUpdate, { sessionUpdate: "subagent_update" }>;
type SessionMessage = Extract<SessionUpdate, { sessionUpdate: "session_message" }>;

/** What subagents need of the turn runner: channels registered like any thread's. */
export interface SubagentHost {
  /** The channel that carries a thread, created if need be. */
  channelFor(threadId: string): SessionChannel;
  /** Routes an agent session's updates and questions to `channel`. */
  listen(acpSessionId: string, channel: SessionChannel): void;
}

export interface NativeSubagentDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly host: SubagentHost;
}

/** What a parent session announced, and how its current run is drawn. */
interface Child {
  readonly acpSessionId: string;
  readonly threadId: string;
  readonly parentThreadId: string;
  readonly channel: SessionChannel;
  title: string;
  agent: string;
  prompt: string | undefined;
  /** The parent's `task` row for the current run; a child the parent messages again runs again. */
  toolCallId: string;
  runs: number;
  /** The run's state as last drawn on the parent's row. */
  drawn: "running" | "settled";
  report: string | undefined;
  /** Messages already taken: Claude sends each on both the parent's session and the child's. */
  readonly seenMessages: Set<string>;
}

/** The parent row's label for a child the agent named nothing. */
const UNNAMED = "Subagent";

export class NativeSubagents {
  readonly #deps: NativeSubagentDeps;
  readonly #children = new Map<string, Child>();

  constructor(deps: NativeSubagentDeps) {
    this.#deps = deps;
  }

  /** Takes an update from `channel`'s session; true when it was about a subagent. */
  observe(channel: SessionChannel, update: SessionUpdate): boolean {
    switch (update.sessionUpdate) {
      case "subagent_update":
        this.#subagentUpdate(channel, update);
        return true;
      case "session_message":
        this.#message(update);
        return true;
      case "session_message_chunk":
        // Neither adapter streams a message in chunks (measured): each
        // `session_message` carries its whole content.
        return true;
      default:
        return false;
    }
  }

  /** The thread ids of `threadId`'s children that are mid-run. */
  runningChildren(threadId: string): string[] {
    return [...this.#children.values()]
      .filter((child) => child.parentThreadId === threadId && child.channel.running)
      .map((child) => child.threadId);
  }

  #subagentUpdate(parent: SessionChannel, update: SubagentUpdate): void {
    const known = this.#children.get(update.sessionId);
    const child = known ?? this.#announce(parent, update);
    if (known) this.#relabel(child, update);
    const state = update.state?.state;
    if (state === "running") this.#run(child);
    else if (state === "idle") this.#settle(child, (update.state as { stopReason?: string }).stopReason);
  }

  #announce(parent: SessionChannel, update: SubagentUpdate): Child {
    const parentRow = this.#deps.store.sessions.get(parent.sessionId)!;
    const title = update.title?.trim() || UNNAMED;
    const threadId = this.#childThread(parentRow, parent.agentId!, update, title);
    const channel = this.#deps.host.channelFor(threadId);
    Object.assign(channel, {
      agentId: parent.agentId,
      acpSessionId: update.sessionId,
      pooled: parent.pooled,
      parentDriven: true,
      // Nobody watches a child thread for questions: they go where the person is.
      askIn: parent.askIn ?? parent.sessionId,
    });
    this.#deps.host.listen(update.sessionId, channel);
    const child: Child = {
      acpSessionId: update.sessionId,
      threadId,
      parentThreadId: parent.sessionId,
      channel,
      title,
      agent: update.description?.trim() || "subagent",
      prompt: undefined,
      toolCallId: "",
      runs: 0,
      drawn: "settled",
      report: undefined,
      seenMessages: new Set(),
    };
    channel.mirror = (event) => this.#mirror(child, event);
    this.#children.set(update.sessionId, child);
    return child;
  }

  /** The child's thread: the one an earlier run of oren made for it, or a new one. */
  #childThread(parent: SessionRow, agentId: string, update: SubagentUpdate, title: string): string {
    const { sessions } = this.#deps.store;
    const existing = sessions.byAgentSessions([update.sessionId]).get(update.sessionId);
    if (existing) return existing;
    const id = randomUUID();
    sessions.create({
      id,
      cwd: update.cwd ?? parent.cwd,
      provider: agentId,
      model: parent.lastModel ?? parent.model,
      parentId: parent.id,
      kind: "subagent",
      name: title,
    });
    sessions.setAcpSession(id, agentId, update.sessionId);
    this.#deps.live.status(id, "created");
    return id;
  }

  #relabel(child: Child, update: SubagentUpdate): void {
    const title = update.title?.trim();
    const agent = update.description?.trim();
    if (!title && !agent) return;
    if (title) child.title = title;
    if (agent) child.agent = agent;
    if (title) {
      this.#deps.store.sessions.rename(child.threadId, title);
      this.#deps.live.status(child.threadId, "renamed");
    }
    if (child.drawn === "running") this.#emitParent(child, { type: "tool-input-updated", data: this.#taskCall(child) });
  }

  /** A run starts: the child's turn opens and the parent gets a row for it. */
  #run(child: Child): void {
    if (!child.channel.running) child.channel.beginTurn({ agentId: child.channel.agentId!, model: this.#modelOf(child) });
    if (child.drawn === "running") return;
    child.runs += 1;
    child.toolCallId = `subagent:${child.acpSessionId}:${child.runs}`;
    child.drawn = "running";
    child.report = undefined;
    this.#emitParent(child, { type: "tool-input-start", data: { toolCallId: child.toolCallId, toolName: "task" } });
    this.#emitParent(child, { type: "tool-call", data: this.#taskCall(child) });
  }

  /** A run ends: the child's turn closes and the parent's row takes the report. */
  #settle(child: Child, stopReason: string | undefined): void {
    const cancelled = stopReason === "cancelled";
    if (child.channel.running) child.channel.endTurn({ stopReason: stopReason ?? "end_turn" } as PromptResponse);
    if (child.drawn !== "running") return;
    child.drawn = "settled";
    const { toolCallId } = child;
    this.#emitParent(child, { type: "subagent-finish", data: { toolCallId, agent: child.agent } });
    this.#emitParent(
      child,
      cancelled
        ? { type: "tool-error", data: { toolCallId, error: "Interrupted" } }
        : { type: "tool-result", data: { toolCallId, output: child.report ?? this.#lastReply(child) } },
    );
  }

  /**
   * What the child said last: its report when that has not arrived yet —
   * Codex sends the report after the idle state (measured), and it is the
   * same text.
   */
  #lastReply(child: Child): string {
    const messages = this.#deps.live.get(child.threadId).transcript.messages as readonly TranscriptMessage[];
    return replyText(messages.at(-1));
  }

  /**
   * A message between a parent and its child: the prompt going down, drawn
   * as the child's first message with a card back to the parent; or the
   * report coming up, the parent row's result.
   */
  #message(update: SessionMessage): void {
    const text = textOf(update.content);
    if (!text) return;
    const down = update.recipientSessionId ? this.#children.get(update.recipientSessionId) : undefined;
    const up = update.senderSessionId ? this.#children.get(update.senderSessionId) : undefined;
    const child = down ?? up;
    if (!child || child.seenMessages.has(update.messageId)) return;
    child.seenMessages.add(update.messageId);
    if (down) this.#prompted(down, update.messageId, text);
    else if (up) up.report = text;
  }

  #prompted(child: Child, messageId: string, text: string): void {
    child.prompt = text;
    const parent = this.#deps.store.sessions.get(child.parentThreadId);
    this.#deps.store.sessions.noteFirstUserMessage(child.threadId, text);
    this.#deps.live.emit(child.threadId, {
      type: "user-message",
      data: {
        id: messageId,
        text,
        ts: Date.now(),
        agent: child.channel.agentId,
        ...(parent ? { team: { kind: "spawn", from: { id: parent.id, title: threadTitle(parent) }, title: child.title } } : {}),
      },
    });
    if (child.drawn === "running") this.#emitParent(child, { type: "tool-input-updated", data: this.#taskCall(child) });
  }

  /** The child's own steps, mirrored into the parent row's nested log. */
  #mirror(child: Child, event: TranscriptEvent): void {
    if (child.drawn !== "running") return;
    const { toolCallId, agent } = child;
    if (event.type === "tool-call") {
      const { toolName, input } = event.data as { toolName: string; input: unknown };
      this.#emitParent(child, { type: "subagent-tool", data: { toolCallId, agent, toolName, input } });
    } else if (event.type === "text-delta") {
      this.#emitParent(child, { type: "subagent-delta", data: { toolCallId, agent, text: event.data } });
    }
  }

  /** The parent row's call: `task <agent>`, labelled by its title, linked to the child thread. */
  #taskCall(child: Child) {
    return {
      toolCallId: child.toolCallId,
      toolName: "task",
      input: {
        description: child.title,
        agent: child.agent,
        ...(child.prompt ? { prompt: child.prompt } : {}),
        threadId: child.threadId,
      },
    };
  }

  #modelOf(child: Child): string {
    const row = this.#deps.store.sessions.get(child.threadId);
    return row?.lastModel ?? row?.model ?? "default";
  }

  #emitParent(child: Child, event: TranscriptEvent): void {
    this.#deps.live.emit(child.parentThreadId, event);
  }
}

function textOf(content: readonly ContentBlock[] | null | undefined): string {
  return (content ?? [])
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("")
    .trim();
}
