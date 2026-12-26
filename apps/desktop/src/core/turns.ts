/**
 * Running a turn: the person's message to the agent and everything the
 * agent does until it stops.
 *
 * begin → open the agent's session → set its mode, model and thinking →
 * prompt → end. The updates themselves flow through the thread's channel
 * (channel.ts), which also carries what the agent does between turns.
 */
import { randomUUID } from "node:crypto";

import type { ContentBlock, McpServer, PromptResponse } from "@agentclientprotocol/sdk";
import type { TeamEntryMeta, TranscriptMessage } from "@oren/transcript";

import type { Agent, McpTransports, OpenedSession, SessionMeta, SessionOpen } from "../acp/connection.js";
import { imageFinderFor } from "../acp/generatedImages.js";
import { kindOf } from "../agents/registry.js";
import { OREN_SERVER_NAME } from "../mcp/host.js";
import { OREN_INSTRUCTIONS } from "../mcp/instructions.js";

import type { Store } from "../store/index.js";
import { changesFor, splitModelId } from "./agentOptions.js";
import type { AgentPool } from "./agentPool.js";
import { dispatchClaudeSkills } from "../skills/claudeDispatch.js";
import { MessageImages } from "./messageImages.js";
import { combineQueued, promptBlocks, textBlocks } from "./promptBlocks.js";
import type { Prompts } from "./prompts.js";
import { SessionChannel, type TurnOptions } from "./channel.js";
import { handoffFor } from "./handoff.js";
import { messageText } from "./conversation.js";
import { removeMessage, unansweredMessage } from "./takeBack.js";
import { knownOptions, rememberOptions } from "./knownOptions.js";
import type { LiveSessions } from "./live.js";
import { NativeSubagents } from "./nativeSubagents.js";
import { threadFolder, type TurnCheckpointer } from "./turnCheckpoints.js";

export interface SendParams {
  readonly sessionId: string;
  /** The client's id for the message, so its own copy and the transcript's are one. */
  readonly messageId?: string;
  readonly input: string;
  /** `at`: where in `input` the image was placed; images without one go first. */
  readonly images?: readonly { data: string; mediaType: string; at?: number }[];
  /** `<agent>/<model>`; the thread's last choice when absent. */
  readonly model?: string;
  readonly thinking?: string;
  /** An agent mode id (Claude's `plan`, Codex's `read-only`…). */
  readonly mode?: string;
  /** Fast mode on or off (Claude's `speed`); the session's last setting when absent. */
  readonly fast?: boolean;
  /** Sent by another thread, not typed: the transcript draws it as that thread's card. */
  readonly team?: TeamEntryMeta;
  /** What the agent is sent in place of `input`, when oren answers a command itself (`/goal`). */
  readonly agentText?: string;
  /**
   * Run in a new agent session that hears nothing of the thread before it —
   * a scheduled task's "One thread, fresh session each run".
   */
  readonly freshSession?: boolean;
}

/** How a turn ended, for what runs after it: goals, recovery, subthreads. */
export interface TurnEnd {
  readonly outcome: "done" | "cancelled" | "error";
  /** Why it failed, when it did. */
  readonly error?: unknown;
}

/** A turn oren starts on its own (a goal's next step, a resumed turn): no message from the person. */
export interface FollowUp {
  /** What the agent is told. */
  readonly prompt: string;
  /** The row the transcript shows for it, in place of a message. */
  readonly note: string;
  /** `<agent>/<model>`; the thread's last choice when absent. */
  readonly model?: string;
}

export interface CompactResult {
  readonly summary: string;
  readonly cutAt: number;
  readonly tokensBefore: number;
  readonly tokensAfter: number;
}

export interface TurnDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly pool: AgentPool;
  readonly prompts: Prompts;
  /** What a session of the agent opens with: its settings and skills. */
  readonly sessionMeta: (agentId: string) => SessionMeta | undefined;
  /** The skills the agent answers to in `cwd` — what a `$name` in a prompt may mean. */
  readonly skillNames?: (agentId: string, cwd: string) => ReadonlySet<string>;
  readonly now?: () => number;
  /** The MCP servers a thread's agent session opens with, given what the adapter takes. */
  readonly mcpServers?: (sessionId: string, transports: McpTransports) => readonly McpServer[];
  /** A turn started, before anything can fail. */
  readonly onTurnStart?: (sessionId: string, turn: TurnOptions) => void;
  /** A turn finished (or failed) — subthreads tell their parent, goals go on. */
  readonly onTurnEnd?: (sessionId: string, end: TurnEnd) => void;
  /** What the prompt's references (threads, projects, models, PRs) mean, for the agent (contextMentions.ts). */
  readonly promptContext?: (input: string) => string | undefined;
  /** How long a stopped turn waits for the agent to end it; STOP_GRACE_MS by default. */
  readonly stopGraceMs?: number;
  /** The environment an agent runs in: where it keeps what it saves (generated images). */
  readonly agentEnv?: (agentId: string) => NodeJS.ProcessEnv;
  /** Whether starting the agent downloads its program first (agents/nativePrograms.ts). */
  readonly programMissing?: (agentId: string) => boolean;
  /** Snapshots the thread's folder around each prompted turn (turnCheckpoints.ts). */
  readonly checkpoints?: TurnCheckpointer;
  /** Keeps the images sent with a message, so the thread can show them; none are kept without it. */
  readonly messageImages?: MessageImages;
}

/**
 * How long oren waits, after a stop, for the agent to end the turn itself
 * before ending it here. ACP asks the client to treat unfinished tool calls
 * as cancelled at once; an agent that is slow to answer the cancel — or never
 * does — left the call shimmering as if still running. Claude answers in
 * milliseconds (measured 2026-12-19), so it never waits this long.
 */
const STOP_GRACE_MS = 2_000;

/** What a turn does beyond the shared begin/open/end. */
interface TurnSteps {
  /** Runs right after the turn begins, before anything that can fail. */
  readonly begin?: () => void;
  /** A prompted turn: the folder is checkpointed before and after it. */
  readonly checkpoint?: boolean;
  /** Sends the prompt. `send` leaves it unsent when the turn was stopped first. */
  readonly prompt: (channel: SessionChannel, send: SendPrompt) => Promise<PromptResponse>;
}

type SendPrompt = (blocks: () => ContentBlock[]) => Promise<PromptResponse>;

/** A message a stop gave back: it is out of the thread, and the input's again. */
export interface TakenBack {
  readonly id: string;
  readonly text: string;
}

export interface CancelOptions {
  /** Send what was queued behind the turn at once, as one message. */
  readonly sendQueued?: boolean;
  /** Give back what the agent has not answered: the turn's own message, and the queue. */
  readonly takeBack?: boolean;
}

/** An adapter that doesn't say takes stdio MCP servers only. */
const NO_NETWORK_MCP: McpTransports = { http: false, sse: false };

/** Shown in the thread while its first turn waits for the agent's program. */
const DOWNLOAD_NOTE = "Downloading the agent. This happens once and can take a minute or two.";

/** The slash command both agents compact with. */
const COMPACT_COMMAND = "/compact";

export class Turns {
  readonly #deps: TurnDeps;
  readonly #now: () => number;
  readonly #channels = new Map<string, SessionChannel>();
  /**
   * Agent sessions told oren's instructions in their first prompt, this run. An
   * agent without a system-prompt hook (opencode, Grok) only hears them that
   * way, so a session it RESUMES — one from before oren briefed agents, or from
   * another run — must be told too, or it never learns oren's tools exist. Kept
   * per run, not stored: one repeat after a restart costs a few hundred tokens.
   */
  readonly #briefed = new Set<string>();
  /**
   * Messages sent while a turn ran, for an agent that can't take them into
   * that turn (no ACP steering — Codex): each starts a turn of its own once
   * the thread is idle, oldest first.
   */
  readonly #held = new Map<string, SendParams[]>();
  /**
   * Every message still queued (steered but not taken in, or held), by id, in
   * the order it was sent: what an interrupt-and-send gathers back up. A
   * message leaves when the agent takes it, its turn starts, or it is dropped
   * — and a late steering answer for one that has left is ignored.
   */
  readonly #queued = new Map<string, SendParams>();
  readonly #subagents: NativeSubagents;

  constructor(deps: TurnDeps) {
    this.#deps = deps;
    this.#now = deps.now ?? Date.now;
    this.#subagents = new NativeSubagents({
      store: deps.store,
      live: deps.live,
      host: { channelFor: (threadId) => this.#channelFor(threadId), listen: (acp, channel) => deps.pool.listen(acp, channel) },
    });
  }

  running(sessionId: string): boolean {
    return this.#channels.get(sessionId)?.running === true;
  }

  /** Whether any thread is mid-turn on `agentId`. */
  runningOn(agentId: string): boolean {
    return this.#channelsOn(agentId).some((channel) => channel.running);
  }

  /**
   * Whether stopping `agentId`'s adapter would cut something off: a turn, or
   * a background shell — the adapter's own child, which dies with it.
   */
  busyOn(agentId: string): boolean {
    return this.#channelsOn(agentId).some(
      (channel) => channel.running || channel.shells.list().some((shell) => shell.running),
    );
  }

  #channelsOn(agentId: string): SessionChannel[] {
    return [...this.#channels.values()].filter((channel) => channel.agentId === agentId);
  }

  /** Threads with background shells still running, and how many each. */
  runningShells(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [sessionId, channel] of this.#channels) {
      const running = channel.shells.list().filter((shell) => shell.running).length;
      if (running > 0) out[sessionId] = running;
    }
    return out;
  }

  /** The thread's channel, if it has talked to an agent since oren started. */
  channel(sessionId: string): SessionChannel | undefined {
    return this.#channels.get(sessionId);
  }

  /**
   * Starts a turn and returns at once; the turn streams as events. While a
   * turn is running the message is queued instead: handed to that turn the
   * agent's own way (ACP steering) when the agent can take it, held for a
   * turn of its own when it can't — and anything the agent was waiting on the
   * person for is refused, since the message answers it.
   */
  start(params: SendParams): void {
    if (this.#deps.store.sessions.get(params.sessionId)?.kind === "subagent") {
      throw new Error("A subagent's thread is run by the agent that started it; reply in the parent thread");
    }
    if (this.running(params.sessionId)) {
      // Queued first, so the message is already on its way when the refusal frees the agent.
      this.#queue(params);
      this.#deps.prompts.dismissSession(params.sessionId);
      return;
    }
    const claimed = this.#claim(params.sessionId, params.model);
    if (params.freshSession) this.#deps.store.agentSessions.forgetAll(params.sessionId);
    // `/compact` typed in the composer is the person asking: it draws as manual.
    const turn = isCompactCommand(params.input) ? { ...claimed, compaction: "manual" as const } : claimed;
    void this.#run(params.sessionId, turn, {
      begin: () => this.#noteUserMessage(params, turn.agentId),
      checkpoint: true,
      prompt: async (channel, send) => {
        await this.#configure(channel, turn.model, params);
        return send(() => {
          const handoff = params.freshSession ? void channel.takeHandoff() : this.#takeHandoff(channel, turn.agentId);
          return [...textBlocks([channel.takeInstructions(), handoff]), ...this.#withSkills(turn.agentId, params)];
        });
      },
    });
  }

  /**
   * A turn oren starts itself, drawn as a note rather than a message from the
   * person; false when the thread is busy (a turn running, or one queued).
   */
  followUp(sessionId: string, followUp: FollowUp): boolean {
    if (this.running(sessionId) || this.hasQueued(sessionId)) return false;
    const turn = this.#claim(sessionId, followUp.model);
    void this.#run(sessionId, turn, {
      begin: () => this.#deps.live.emit(sessionId, { type: "hook-message", data: followUp.note }),
      prompt: (channel, send) =>
        send(() => textBlocks([channel.takeInstructions(), this.#takeHandoff(channel, turn.agentId), followUp.prompt])),
    });
    return true;
  }

  /** Whether a message waits behind the running turn, or for the thread to go idle. */
  hasQueued(sessionId: string): boolean {
    return (this.#held.get(sessionId)?.length ?? 0) > 0 || this.#pendingIds(sessionId).size > 0;
  }

  /** The handoff the agent is owed, if any, drawn in the reply as the row that says what it covered. */
  #takeHandoff(channel: SessionChannel, agentId: string): string | undefined {
    const handoff = channel.takeHandoff();
    if (!handoff) return undefined;
    const { text, ...covered } = handoff;
    this.#deps.live.emit(channel.sessionId, { type: "handoff", data: { ...covered, to: agentId } });
    return text;
  }

  /** The prompt as the agent takes it: Claude needs `$skill` written as its `/skill`. */
  #withSkills(agentId: string, params: SendParams): ContentBlock[] {
    const blocks = this.#blocks(params);
    if (kindOf(this.#deps.store.settings, agentId) !== "claude-code" || !this.#deps.skillNames) return blocks;
    const row = this.#deps.store.sessions.get(params.sessionId);
    return dispatchClaudeSkills(blocks, this.#deps.skillNames(agentId, row ? threadFolder(row) : ""));
  }

  /** The prompt as ACP content, with what its references mean after it. */
  #blocks(params: SendParams): ContentBlock[] {
    const context = this.#deps.promptContext?.(params.input);
    return [...promptBlocks(params), ...(context ? [{ type: "text" as const, text: context }] : [])];
  }

  /** Runs the agent's own `/compact` as a turn of its own, and answers with its summary. */
  async compact(sessionId: string): Promise<CompactResult> {
    const turn = { ...this.#claim(sessionId, undefined), compaction: "manual" as const };
    const summary = await this.#run(sessionId, turn, {
      prompt: (_channel, send) => send(() => textBlocks([COMPACT_COMMAND])),
    });
    return { summary: summary ?? "", cutAt: 0, tokensBefore: 0, tokensAfter: 0 };
  }

  /**
   * Stops the running turn. With `sendQueued`, what was queued behind it is
   * not dropped but sent at once — as one message, the turn right after this
   * one stops (the Claude Code terminal's Esc). Otherwise stop means stop:
   * nothing queued goes on without it. With `takeBack`, whatever the agent
   * has not answered comes back, oldest first, instead of staying behind.
   */
  async cancel(sessionId: string, options: CancelOptions = {}): Promise<TakenBack[]> {
    const channel = this.#channels.get(sessionId);
    if (!channel?.running) return [];
    const ended = channel.whenEnded();
    const stoppedId = this.#lastUserMessageId(sessionId);
    const pending = this.#pendingIds(sessionId);
    const queued = [...this.#queued.values()].filter((params) => params.sessionId === sessionId && pending.has(params.messageId!));
    for (const [id, params] of this.#queued) if (params.sessionId === sessionId) this.#queued.delete(id);
    channel.dropSteered();
    for (const held of this.#held.get(sessionId) ?? []) {
      this.#deps.live.emit(sessionId, { type: "user-queued-drop", data: { id: held.messageId } });
    }
    this.#held.delete(sessionId);
    if (options.sendQueued && queued.length > 0) {
      // Held, so it starts the moment the cancelled turn has ended.
      this.#held.set(sessionId, [combineQueued(queued)]);
    }
    this.#deps.prompts.cancelSession(sessionId);
    // An agent still getting ready has nothing to stop: the turn is over now.
    if (channel.requestStop().sent) this.#stopAfterGrace(channel);
    else this.#stopNow(channel);
    // Stop means the subagents it started too, whether or not the agent stops them itself.
    const children = this.#subagents.runningChildren(sessionId).map((child) => this.cancel(child));
    if (channel.pooled && channel.acpSessionId) await channel.pooled.agent.cancel(channel.acpSessionId);
    await Promise.all(children);
    if (!options.takeBack) return [];
    await ended;
    return [...this.#takeBackUnanswered(sessionId, stoppedId), ...queued.filter((params) => !params.team).map(takenBackOf)];
  }

  #lastUserMessageId(sessionId: string): string | undefined {
    return this.#deps.live.get(sessionId).transcript.messages.findLast((message) => message.role === "user")?.id;
  }

  /**
   * The stopped turn's message, out of the thread, when the agent had not
   * answered it. One sent while the stop was finishing is not it, and runs on.
   */
  #takeBackUnanswered(sessionId: string, stoppedId: string | undefined): TakenBack[] {
    const message = unansweredMessage(this.#deps.live.get(sessionId).transcript.messages);
    if (!message || message.id !== stoppedId) return [];
    removeMessage(this.#deps, sessionId, message.id);
    this.#deps.checkpoints?.takeBack(sessionId, message.id);
    return [{ id: message.id, text: messageText(message) }];
  }

  /** Ends the stopped turn here if the agent hasn't by the end of the grace period. */
  #stopAfterGrace(channel: SessionChannel): void {
    const turn = channel.currentTurn;
    setTimeout(() => {
      if (channel.currentTurn === turn) this.#stopNow(channel);
    }, this.#deps.stopGraceMs ?? STOP_GRACE_MS);
  }

  #stopNow(channel: SessionChannel): void {
    if (!channel.stop()) return;
    this.#deps.checkpoints?.end(channel.sessionId);
    this.#deps.onTurnEnd?.(channel.sessionId, { outcome: "cancelled" });
  }

  /** Forgets a deleted thread's channel. */
  forget(sessionId: string): void {
    for (const [id, params] of this.#queued) if (params.sessionId === sessionId) this.#queued.delete(id);
    this.#held.delete(sessionId);
    const channel = this.#channels.get(sessionId);
    if (channel?.acpSessionId) this.#deps.pool.unlisten(channel.acpSessionId, channel);
    channel?.shells.dispose();
    this.#channels.delete(sessionId);
  }

  /** Checks the thread can take a turn and decides which agent and model it runs on. */
  #claim(sessionId: string, model: string | undefined): TurnOptions {
    const row = this.#deps.store.sessions.get(sessionId);
    if (!row) throw new Error(`Unknown sessionId: ${sessionId}`);
    if (this.running(sessionId)) throw new Error(`session ${sessionId} already has a turn running (cancel it first)`);
    return splitModelId(model ?? `${row.lastProvider ?? row.provider}/${row.lastModel ?? row.model}`);
  }

  /**
   * The life of one turn: begin (and `steps.begin`, before anything can
   * fail), open the agent's session, prompt, end — and always end, so the
   * thread never sticks "running". Resolves with the summary of any
   * compaction it ran.
   */
  async #run(sessionId: string, turn: TurnOptions, steps: TurnSteps): Promise<string | undefined> {
    const channel = this.#channelFor(sessionId);
    // The thread before this turn's message: what an agent session that missed some of it is told.
    const history = this.#deps.live.get(sessionId).transcript.messages.slice() as readonly TranscriptMessage[];
    this.#deps.store.sessions.setLastModel(sessionId, turn.agentId, turn.model);
    channel.beginTurn(turn);
    const current = channel.currentTurn;
    this.#deps.onTurnStart?.(sessionId, turn);
    steps.begin?.();
    let response: PromptResponse | undefined;
    let failure: unknown;
    try {
      // The folder is saved while the agent's session opens; the prompt waits for both.
      const baseline = steps.checkpoint ? this.#deps.checkpoints?.begin(sessionId) : undefined;
      await Promise.all([baseline, this.#open(channel, turn.agentId, history)]);
      response = await steps.prompt(channel, (blocks) => channel.prompt(current, blocks));
    } catch (error) {
      failure = error;
      if (channel.currentTurn === current) channel.emitError(error instanceof Error ? error.message : String(error));
    }
    // Already ended by a stop the agent was too slow to answer: what came
    // back belongs to that turn, not to one started since.
    if (channel.currentTurn !== current) return undefined;
    if (steps.checkpoint) this.#deps.checkpoints?.end(sessionId);
    const summary = channel.endTurn(response).compactSummary;
    if (response) this.#noteSeen(channel);
    this.#deps.onTurnEnd?.(sessionId, turnEndOf(response, failure));
    return summary;
  }

  #noteUserMessage(params: SendParams, agentId: string): void {
    this.#deps.store.sessions.noteFirstUserMessage(params.sessionId, params.input);
    const id = params.messageId ?? randomUUID();
    this.#deps.live.emit(params.sessionId, {
      type: "user-message",
      data: {
        id,
        text: params.input,
        ts: this.#now(),
        agent: agentId,
        ...(params.team ? { team: params.team } : {}),
      },
    });
    const images = MessageImages.event(this.#saveImages(params, id));
    if (images) this.#deps.live.emit(params.sessionId, images);
  }

  #saveImages(params: SendParams, messageId: string): string[] {
    if (!params.images?.length || !this.#deps.messageImages) return [];
    return this.#deps.messageImages.save(params.sessionId, messageId, params.images);
  }

  /** A message sent mid-turn: shown as queued, then steered into the turn or held for the next. */
  #queue(params: SendParams): void {
    if (!this.#deps.store.sessions.get(params.sessionId)) throw new Error(`Unknown sessionId: ${params.sessionId}`);
    const channel = this.#channelFor(params.sessionId);
    const queued = { ...params, messageId: params.messageId ?? randomUUID() };
    const imagePaths = this.#saveImages(queued, queued.messageId);
    const message = {
      id: queued.messageId,
      text: queued.input,
      agentId: channel.agentId,
      ...(queued.team ? { team: queued.team } : {}),
      ...(imagePaths.length > 0 ? { imagePaths } : {}),
    };
    this.#pruneQueued(params.sessionId);
    this.#queued.set(message.id, queued);
    this.#deps.live.emit(params.sessionId, {
      type: "user-queued",
      data: {
        id: message.id,
        text: message.text,
        ts: this.#now(),
        ...(message.agentId ? { agent: message.agentId } : {}),
        ...(imagePaths.length > 0 ? { images: imagePaths } : {}),
      },
    });
    const agent = channel.pooled?.agent;
    const acpSessionId = channel.acpSessionId;
    if (!agent?.canSteer || !acpSessionId) {
      this.#hold(queued);
      return;
    }
    // Listed before the request: the agent can read it before the request returns.
    channel.expectSteered(message);
    agent.steer(acpSessionId, this.#blocks(queued)).then(
      (outcome) => {
        // Injected stays listed: until the agent's next step reads it, it is
        // still queued as far as anyone can see — and an interrupt sends it.
        if (outcome === "injected" || !this.#queued.has(message.id)) return;
        // The turn ended on the agent's side before the message got there.
        channel.forgetSteered(message.id);
        this.#hold(queued);
      },
      () => {
        if (!this.#queued.has(message.id)) return;
        channel.forgetSteered(message.id);
        this.#hold(queued);
      },
    );
  }

  /** Forgets queued messages the agent has since taken in. */
  #pruneQueued(sessionId: string): void {
    const pending = this.#pendingIds(sessionId);
    for (const [id, params] of this.#queued) {
      if (params.sessionId === sessionId && !pending.has(id)) this.#queued.delete(id);
    }
  }

  #pendingIds(sessionId: string): Set<string> {
    const steered = this.#channels.get(sessionId)?.steeredIds() ?? [];
    return new Set([...steered, ...(this.#held.get(sessionId) ?? []).flatMap((held) => (held.messageId ? [held.messageId] : []))]);
  }

  /** Keeps a message for its own turn, which starts as soon as the thread is idle. */
  #hold(params: SendParams): void {
    const held = this.#held.get(params.sessionId) ?? [];
    held.push(params);
    this.#held.set(params.sessionId, held);
    this.#sendHeld(params.sessionId);
  }

  #sendHeld(sessionId: string): void {
    if (this.running(sessionId)) return;
    const held = this.#held.get(sessionId);
    const next = held?.shift();
    if (held?.length === 0) this.#held.delete(sessionId);
    if (!next) return;
    if (next.messageId) this.#queued.delete(next.messageId);
    try {
      this.start(next);
    } catch (error) {
      this.#deps.live.emit(sessionId, { type: "user-queued-drop", data: { id: next.messageId } });
      this.#channels.get(sessionId)?.emitError(error instanceof Error ? error.message : String(error));
    }
  }

  #channelFor(sessionId: string): SessionChannel {
    let channel = this.#channels.get(sessionId);
    if (!channel) {
      channel = new SessionChannel(sessionId, this.#deps);
      channel.onIdle = () => this.#sendHeld(sessionId);
      channel.subagents = this.#subagents;
      this.#channels.set(sessionId, channel);
    }
    return channel;
  }

  /**
   * The agent's session for this thread: the one it has open already when it
   * ran the last turn, else the one it had here before — re-opened, after a
   * restart or a switch back from another agent — else a new one. Whatever
   * that session missed of the thread rides ahead of the prompt (handoff.ts).
   */
  #open(channel: SessionChannel, agentId: string, history: readonly TranscriptMessage[]): Promise<void> {
    // One at a time: a turn stopped while its session opened can be followed
    // by another at once, and two sessions opening would leave the thread
    // listening to the wrong one.
    const open = () => this.#openSession(channel, agentId, history);
    channel.opening = channel.opening.then(open, open);
    return channel.opening;
  }

  async #openSession(channel: SessionChannel, agentId: string, history: readonly TranscriptMessage[]): Promise<void> {
    const { sessions, agentSessions, settings } = this.#deps.store;
    const row = sessions.get(channel.sessionId)!;
    if (this.#deps.programMissing?.(agentId)) {
      this.#deps.live.emit(channel.sessionId, { type: "hook-message", data: DOWNLOAD_NOTE });
    }
    const pooled = await this.#deps.pool.get(agentId);
    const known = agentSessions.get(channel.sessionId, agentId);
    const missed = (seenId: string | null) => handoffFor({ threadId: channel.sessionId, history, seenId });
    if (known && channel.acpSessionId === known.acpSession && pooled.opened.has(known.acpSession) && channel.pooled === pooled) {
      channel.handoffDue = missed(known.seenId);
      return;
    }
    const servers = this.#deps.mcpServers?.(channel.sessionId, pooled.agent.mcpTransports ?? NO_NETWORK_MCP) ?? [];
    const open: SessionOpen = { meta: this.#deps.sessionMeta(agentId), mcpServers: servers, instructions: instructionsFor(servers) };
    const opened = await openAgentSession(pooled.agent, threadFolder(row), known?.acpSession ?? null, open);
    channel.handoffDue = missed(opened.resumed ? known!.seenId : null);
    pooled.opened.add(opened.sessionId);
    if (channel.acpSessionId) this.#deps.pool.unlisten(channel.acpSessionId, channel);
    // An agent that took them as a system prompt needs no repeat; any other hears them once per session this run.
    const instructionsDue = this.#briefingDue(pooled.agent.takesSystemPrompt === true, opened.sessionId, open.instructions);
    const imageFinder = imageFinderFor(kindOf(settings, agentId), this.#deps.agentEnv?.(agentId) ?? process.env, opened.sessionId);
    Object.assign(channel, { agentId, acpSessionId: opened.sessionId, pooled, options: opened.configOptions, instructionsDue, imageFinder });
    channel.costBaseline = opened.resumed ? (known?.costTotal ?? undefined) : 0;
    channel.contextSizes = opened.contextSizes ?? new Map();
    this.#deps.pool.listen(opened.sessionId, channel);
    // The picker's list comes only from a freshly opened session: after a
    // switch, Codex reports a shorter model list (measured: 6.1 Sol dropped
    // out once 5.6 Luna was set), which would hide models from the picker. Nor
    // from an adapter an update has replaced: it still has the old names.
    const pickable = !opened.resumed && !this.#deps.pool.isOutdated(agentId);
    if (pickable || !knownOptions(settings, agentId)) rememberOptions(settings, agentId, opened.configOptions);
    sessions.setAcpSession(channel.sessionId, agentId, opened.sessionId);
    agentSessions.save(channel.sessionId, agentId, opened.sessionId);
  }

  /**
   * The agent answered a turn that carried what it had missed: its session
   * has now seen the thread to its last message. A turn that didn't carry
   * it (a `/compact` run on its own) leaves it owed.
   */
  #noteSeen(channel: SessionChannel): void {
    if (channel.handoffDue !== undefined || !channel.agentId) return;
    const last = this.#deps.live.get(channel.sessionId).transcript.messages.at(-1);
    if (last) this.#deps.store.agentSessions.markSeen(channel.sessionId, channel.agentId, last.id);
  }

  #briefingDue(takesSystemPrompt: boolean, acpSessionId: string, instructions: string | undefined): string | undefined {
    if (!instructions || takesSystemPrompt || this.#briefed.has(acpSessionId)) return undefined;
    this.#briefed.add(acpSessionId);
    return instructions;
  }

  /** Mode and model first: the thinking levels on offer can depend on the model. */
  async #configure(channel: SessionChannel, model: string, params: SendParams): Promise<void> {
    const { agent } = channel.pooled!;
    const acpSessionId = channel.acpSessionId!;
    for (const step of [{ model, mode: params.mode }, { model, thinking: params.thinking, fast: params.fast }]) {
      for (const change of changesFor(channel.options, step)) {
        channel.options = await agent.setConfigOption(acpSessionId, change.configId, change.value);
      }
    }
  }
}

function takenBackOf(params: SendParams): TakenBack {
  return { id: params.messageId!, text: params.input };
}

function turnEndOf(response: PromptResponse | undefined, error: unknown): TurnEnd {
  if (!response) return { outcome: "error", error };
  return { outcome: response.stopReason === "cancelled" ? "cancelled" : "done" };
}

function isCompactCommand(input: string): boolean {
  const text = input.trim();
  return text === COMPACT_COMMAND || text.startsWith(`${COMPACT_COMMAND} `);
}

/** oren's instructions go with oren's server: a thread that opens without it hears nothing about its tools. */
function instructionsFor(servers: readonly McpServer[]): string | undefined {
  return servers.some((server) => server.name === OREN_SERVER_NAME) ? OREN_INSTRUCTIONS : undefined;
}

/**
 * Re-opens the agent's previous session when there is one, else (or when
 * that fails) opens a new one — and says which, since a new session needs
 * the whole thread told to it.
 */
async function openAgentSession(
  agent: Agent,
  cwd: string,
  previous: string | null,
  open: SessionOpen,
): Promise<OpenedSession & { readonly resumed: boolean }> {
  if (previous !== null) {
    const reopened = await agent.reopenSession(previous, cwd, open).catch(() => null);
    if (reopened) return { ...reopened, resumed: true };
  }
  return { ...(await agent.newSession(cwd, open)), resumed: false };
}
