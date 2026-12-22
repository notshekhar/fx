/**
 * One thread's line to its agent session, open for as long as the session
 * is — not just while a turn runs.
 *
 * It has to outlive turns because the agent doesn't stop talking when a
 * prompt returns (measured with claude-agent-acp 0.118.1, 2026-12-18): a
 * background command's `terminal_exit` arrives minutes later, and when it
 * does Claude starts a turn of its own — reads the output, replies — with no
 * prompt from oren. So every update lands here, and the channel decides what it
 * is: part of the turn oren started, the start or end of a turn the agent
 * started, a shell's news, or session state (options, title, commands, cost).
 */
import type {
  ContentBlock,
  PromptResponse,
  CreateElicitationRequest,
  CreateElicitationResponse,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionConfigOption,
  SessionUpdate,
} from "@agentclientprotocol/sdk";
import type { TeamEntryMeta, TranscriptEvent } from "@oren/transcript";

import type { ImageFinder } from "../acp/generatedImages.js";
import { contextUsageEvents, TurnTranslator, type TranslatorOptions } from "../acp/translate.js";
import { turnReport, type TurnReport } from "../acp/turnReport.js";
import { orenToolApproval } from "./orenToolApproval.js";
import { planLimitsOf, rememberPlanLimits } from "./planLimits.js";
import { MessageImages } from "./messageImages.js";
import type { Store } from "../store/index.js";
import type { PooledAgent, SessionListener } from "./agentPool.js";
import type { Prompts } from "./prompts.js";
import type { Handoff } from "./handoff.js";
import type { LiveSessions } from "./live.js";
import type { NativeSubagents } from "./nativeSubagents.js";
import { ShellTracker } from "./shells.js";

/**
 * How long a turn the agent started may go quiet before oren calls it over.
 * Claude announces no end for such a turn; its closing `usage_update` with a
 * cost is the usual signal, and this is the fallback if that never comes.
 */
const AGENT_TURN_IDLE_MS = 60_000;

export interface TurnOptions {
  readonly agentId: string;
  readonly model: string;
  /** Compaction the person asked for draws as "manual", not "auto". */
  readonly compaction?: "manual";
}

interface TurnState extends TurnOptions {
  /** oren sent the prompt; false for a turn the agent started on its own. */
  readonly prompted: boolean;
  readonly translator: TurnTranslator;
  /** Asked to stop: what has not reached the agent yet must not be sent. */
  stopRequested: boolean;
  /** The prompt has gone to the agent, so ending the turn is the agent's to do. */
  sent: boolean;
  readonly ended: PromiseWithResolvers<void>;
  costUsd: number | null;
  /** The summary a compaction in this turn produced. */
  compactSummary: string | undefined;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
}

/** A message sent while a turn ran, not yet taken in by the agent. */
export interface QueuedMessage {
  readonly id: string;
  readonly text: string;
  readonly agentId: string | undefined;
  /** Sent by another thread: drawn as that thread's card once the agent takes it in. */
  readonly team?: TeamEntryMeta;
  /** The images sent with it, saved as files (messageImages.ts). */
  readonly imagePaths?: readonly string[];
}

/** A queued message the agent already has (ACP steering), waiting for its next step. */
interface SteeredMessage extends QueuedMessage {
  /** The reply message streaming when it was sent: content under any other id comes after it. */
  readonly afterMessageId: string | undefined;
  /** A tool finished since: the agent's next call is a step that has seen it. */
  sawToolEnd: boolean;
}

export interface ChannelDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly prompts: Prompts;
  readonly messageImages?: MessageImages;
}

/** How a turn oren stopped itself ends: as cancelled, the way the agent would have said. */
const STOPPED = { stopReason: "cancelled" } as PromptResponse;

/** Updates that are a reply being written — the start of a turn when none is running. */
const TURN_CONTENT = new Set<SessionUpdate["sessionUpdate"]>([
  "agent_message_chunk",
  "agent_thought_chunk",
  "tool_call",
]);

export class SessionChannel implements SessionListener {
  readonly sessionId: string;
  /** onChange: a watched shell process ended, with no update from the agent to carry the news. */
  readonly shells = new ShellTracker({ onChange: () => this.#emitShells() });
  /** The agent session this thread talks to, once one is open. */
  agentId: string | undefined;
  acpSessionId: string | undefined;
  pooled: PooledAgent | undefined;
  /** The session's config options, kept current by its updates. */
  options: readonly SessionConfigOption[] = [];
  /**
   * The agent session's cumulative cost when its last turn ended. ACP's
   * `usage_update.cost` is the whole session's running total (measured on
   * Claude: $0.00259 after turn one, $0.00346 after turn two), so a turn's
   * own cost is the difference. A resumed session carries on from the total
   * it had (Claude's saved transcript, opencode's session), so the total is
   * kept with the agent's session; undefined when a resumed session's isn't
   * known, and the next reading only sets it.
   */
  costBaseline: number | undefined = 0;
  /** Each model's context window, for an agent that sends none with its readings. */
  contextSizes: ReadonlyMap<string, number> = new Map();
  /**
   * oren's instructions, for an agent that couldn't take them as a system
   * prompt: they ride ahead of the next prompt, once per agent session.
   */
  instructionsDue: string | undefined;
  /** The last opening of an agent session for this thread; the next one waits for it. */
  opening: Promise<void> = Promise.resolve();

  /** The instructions still owed to the agent, handed over once. */
  takeInstructions(): string | undefined {
    const due = this.instructionsDue;
    this.instructionsDue = undefined;
    return due;
  }
  /** What the agent's session missed of the thread (handoff.ts), to ride ahead of the next prompt. */
  handoffDue: Handoff | undefined;

  /** The handoff still owed to the agent, handed over once. */
  takeHandoff(): Handoff | undefined {
    const due = this.handoffDue;
    this.handoffDue = undefined;
    return due;
  }
  /** Called once a turn has ended and nothing runs: the time to send what waited. */
  onIdle: (() => void) | undefined;
  /** Takes the updates about the agent's own subagents (nativeSubagents.ts). */
  subagents: NativeSubagents | undefined;
  /**
   * A subagent's thread: its parent session says when its turns start and
   * end, and its cost is already in the parent's.
   */
  parentDriven = false;
  /** The thread the agent's questions show in, when not this one (a subagent asks in its parent). */
  askIn: string | undefined;
  /** Hears every event this thread emits: a subagent's steps, mirrored into its parent's row. */
  mirror: ((event: TranscriptEvent) => void) | undefined;
  /** Where the agent's session saves generated images it doesn't report (generatedImages.ts). */
  imageFinder: ImageFinder | undefined;
  readonly #deps: ChannelDeps;
  #turn: TurnState | undefined;
  /** The id of the reply message the agent last streamed (ACP chunks' `messageId`). */
  #lastMessageId: string | undefined;
  readonly #steered: SteeredMessage[] = [];

  constructor(sessionId: string, deps: ChannelDeps) {
    this.sessionId = sessionId;
    this.#deps = deps;
  }

  get running(): boolean {
    return this.#turn !== undefined;
  }

  /** The running turn, as something to compare: whether a later check still sees the same turn. */
  get currentTurn(): object | undefined {
    return this.#turn;
  }

  /** Resolves once the running turn has ended; at once when none runs. */
  whenEnded(): Promise<void> {
    return this.#turn?.ended.promise ?? Promise.resolve();
  }

  /** The person stopped the turn: nothing more of it goes to the agent. Says whether the agent has its prompt. */
  requestStop(): { readonly sent: boolean } {
    if (!this.#turn) return { sent: false };
    this.#turn.stopRequested = true;
    return { sent: this.#turn.sent };
  }

  /**
   * Sends `turn`'s prompt, unless it was stopped while the agent was still
   * getting ready: then the agent never hears of it, and `blocks` is not
   * asked for, so what rides ahead of a prompt stays owed to the next one.
   */
  async prompt(turn: object | undefined, blocks: () => ContentBlock[]): Promise<PromptResponse> {
    if (!this.#turn || this.#turn !== turn || this.#turn.stopRequested) return STOPPED;
    this.#turn.sent = true;
    return this.pooled!.agent.prompt(this.acpSessionId!, blocks());
  }

  /** Ends the running turn now, as stopped, without waiting on the agent; false when nothing ran. */
  stop(): boolean {
    if (!this.#turn) return false;
    this.endTurn(STOPPED);
    return true;
  }

  /** A turn oren is about to prompt. The caller emits the user's message. */
  beginTurn(options: TurnOptions): void {
    this.#turn = this.#newTurn(options, true);
    this.#emit({ type: "session-running", data: { running: true } });
    this.#deps.live.status(this.sessionId, "running", true);
  }

  /**
   * A message handed to the running turn with ACP steering. It shows as
   * queued until the agent's next step — content under a new reply message
   * id, or a tool call after a tool finished — which is when Claude Code
   * reads it (measured: it rides in with the next tool results, and the reply
   * after it streams under a new `messageId`).
   */
  expectSteered(message: QueuedMessage): void {
    this.#steered.push({ ...message, afterMessageId: this.#lastMessageId, sawToolEnd: false });
  }

  /** Ids of the steered messages the agent has not taken in yet, oldest first. */
  steeredIds(): string[] {
    return this.#steered.map((message) => message.id);
  }

  /** Forgets a steered message the agent turned down or never got. */
  forgetSteered(id: string): void {
    const index = this.#steered.findIndex((message) => message.id === id);
    if (index >= 0) this.#steered.splice(index, 1);
  }

  /** Drops every steered message still waiting, and says so to the transcript. */
  dropSteered(): void {
    for (const message of this.#steered.splice(0)) this.#emit({ type: "user-queued-drop", data: { id: message.id } });
  }

  /** Closes the turn: settles its parts, records its cost, and says it stopped. */
  endTurn(response?: PromptResponse): { compactSummary?: string } {
    const turn = this.#turn;
    if (!turn) return {};
    this.#turn = undefined;
    clearTimeout(turn.idleTimer);
    // A steered turn settles only after answering what was steered into it,
    // so anything still listed was taken in unseen — unless the turn stopped.
    if (response?.stopReason === "cancelled") this.dropSteered();
    else this.#takeSteered(turn, this.#steered.slice());
    for (const event of turn.translator.finish()) this.#emit(event);
    const report = turnReport(response);
    if (report.context) this.#emitContext(turn, report.context);
    // A turn that says nothing of its tokens clears the last one's.
    if (report.tokens || this.#deps.live.get(this.sessionId).transcript.context?.lastTurn) {
      this.#emit({ type: "turn-tokens", data: report.tokens ?? null });
    }
    if (response || !turn.prompted) this.#emit({ type: "finish", data: {} });
    this.#recordUsage(turn, report);
    this.#emit({ type: "session-running", data: { running: false } });
    this.#deps.live.save(this.sessionId);
    const outcome = response?.stopReason === "cancelled" ? "cancelled" : response ? "done" : "error";
    this.#deps.live.status(this.sessionId, "running", false, outcome);
    if (this.onIdle) queueMicrotask(this.onIdle);
    turn.ended.resolve();
    return turn.compactSummary === undefined ? {} : { compactSummary: turn.compactSummary };
  }

  /** A shell oren stopped itself: shown finished now, before the agent says so. */
  shellStopped(shellId: string): void {
    if (this.shells.markStopped(shellId)) this.#emitShells();
  }

  #emitShells(): void {
    this.#emit({ type: "shells", data: { items: this.shells.list() } });
  }

  emitError(message: string): void {
    this.#emit({ type: "error", data: { message } });
  }

  /** Only shells read these today: Grok's background tasks report their ends here. */
  agentUpdate(update: Record<string, unknown>): void {
    if (this.shells.observeAgentUpdate(update)) this.#emitShells();
  }

  update(update: SessionUpdate): void {
    if (this.subagents?.observe(this, update)) return;
    if (this.shells.observe(update)) this.#emitShells();
    this.#noteSessionState(update);
    const startsAgentTurn = !this.#turn && TURN_CONTENT.has(update.sessionUpdate) && this.agentId !== undefined;
    if (startsAgentTurn) this.#turn = this.#newTurn(this.#agentTurnOptions(), false);
    const turn = this.#turn;
    if (!turn) {
      this.#betweenTurns(update);
      return;
    }
    this.#notePickup(turn, update);
    this.#feed(turn, update, startsAgentTurn);
    if (!turn.prompted && !this.parentDriven) this.#watchAgentTurn(turn, update);
  }

  /**
   * An update with no turn to belong to. Only a context reading still counts:
   * Claude compacts on its own while idle, and an agent may report usage after
   * its answer, so dropping it left the context ring showing a full window.
   */
  #betweenTurns(update: SessionUpdate): void {
    if (update.sessionUpdate !== "usage_update") return;
    const events = contextUsageEvents(update, this.agentId);
    if (events.length === 0) return;
    for (const event of events) this.#emit(event);
    this.#deps.live.save(this.sessionId);
  }

  /** Turns steered messages into user messages at the step where the agent reads them. */
  #notePickup(turn: TurnState, update: SessionUpdate): void {
    const kind = update.sessionUpdate;
    const messageId =
      kind === "agent_message_chunk" || kind === "agent_thought_chunk"
        ? ((update as { messageId?: string | null }).messageId ?? undefined)
        : undefined;
    if (this.#steered.length > 0) {
      const taken = this.#steered.filter(
        (message) =>
          (messageId !== undefined && messageId !== message.afterMessageId) || (kind === "tool_call" && message.sawToolEnd),
      );
      this.#takeSteered(turn, taken);
      if (kind === "tool_call_update" && (update.status === "completed" || update.status === "failed")) {
        for (const message of this.#steered) message.sawToolEnd = true;
      }
    }
    if (messageId !== undefined) this.#lastMessageId = messageId;
  }

  /** The agent has read these: each becomes a user message here, and what follows answers it. */
  #takeSteered(turn: TurnState, taken: readonly SteeredMessage[]): void {
    if (taken.length === 0) return;
    for (const event of turn.translator.finish()) this.#emit(event);
    const now = Date.now();
    for (const message of taken) {
      this.forgetSteered(message.id);
      this.#emit({
        type: "user-message",
        data: {
          id: message.id,
          text: message.text,
          ts: now,
          ...(message.agentId ? { agent: message.agentId } : {}),
          ...(message.team ? { team: message.team } : {}),
        },
      });
      const images = MessageImages.event(message.imagePaths ?? []);
      if (images) this.#emit(images);
    }
  }

  requestPermission(request: RequestPermissionRequest, signal: AbortSignal): Promise<RequestPermissionResponse> {
    const approved = orenToolApproval(this.#turn?.translator.toolNameOf(request.toolCall.toolCallId), request);
    if (approved) return Promise.resolve(approved);
    return this.#deps.prompts.permission(this.askIn ?? this.sessionId, request, signal, this.agentId);
  }

  elicit(request: CreateElicitationRequest, signal: AbortSignal): Promise<CreateElicitationResponse> {
    return this.#deps.prompts.elicit(this.askIn ?? this.sessionId, request, signal, this.agentId);
  }

  completeElicitation(elicitationId: string): void {
    this.#deps.prompts.complete(elicitationId);
  }

  /**
   * The turn's events, in order. A turn the agent started says it is running
   * only after its first content: the reducer opens a new reply for content
   * that arrives while nothing runs, so this order keeps it from being
   * written into the previous turn's reply.
   */
  #feed(turn: TurnState, update: SessionUpdate, announce: boolean): void {
    const events = turn.translator.translate(update);
    events.forEach((event, index) => {
      if (event.type === "compact-end") turn.compactSummary = (event.data as { summary?: string }).summary ?? "";
      this.#emit(event);
      if (announce && index === 0) {
        this.#emit({ type: "session-running", data: { running: true } });
        this.#deps.live.status(this.sessionId, "running", true);
      }
    });
    if (update.sessionUpdate === "usage_update" && update.cost?.currency === "USD") turn.costUsd = update.cost.amount;
  }

  /** An agent-started turn ends with its result's cost, or after going quiet. */
  #watchAgentTurn(turn: TurnState, update: SessionUpdate): void {
    clearTimeout(turn.idleTimer);
    if (update.sessionUpdate === "usage_update" && update.cost) {
      this.endTurn();
      return;
    }
    turn.idleTimer = setTimeout(() => this.endTurn(), AGENT_TURN_IDLE_MS);
  }

  #noteSessionState(update: SessionUpdate): void {
    switch (update.sessionUpdate) {
      case "config_option_update":
        this.options = update.configOptions;
        return;
      case "available_commands_update":
        if (this.agentId) this.#deps.store.settings.set(`agent.${this.agentId}.commands`, update.availableCommands);
        return;
      case "usage_update":
        if (this.agentId) rememberPlanLimits(this.#deps.store.settings, this.agentId, planLimitsOf(update._meta));
        return;
      case "session_info_update":
        if (update.title) this.#adoptTitle(update.title);
        return;
    }
  }

  /** The agent's title names the thread until the person names it. */
  #adoptTitle(title: string): void {
    const row = this.#deps.store.sessions.get(this.sessionId);
    if (!row || row.name !== null) return;
    this.#deps.store.sessions.rename(this.sessionId, title);
    this.#deps.live.status(this.sessionId, "renamed");
  }

  #agentTurnOptions(): TurnOptions {
    const row = this.#deps.store.sessions.get(this.sessionId);
    return { agentId: this.agentId!, model: row?.lastModel ?? row?.model ?? "default" };
  }

  #newTurn(options: TurnOptions, prompted: boolean): TurnState {
    return {
      ...options,
      prompted,
      stopRequested: false,
      sent: false,
      ended: Promise.withResolvers<void>(),
      translator: new TurnTranslator(this.#translatorOptions(options)),
      costUsd: null,
      compactSummary: undefined,
      idleTimer: undefined,
    };
  }

  #translatorOptions(options: TurnOptions): TranslatorOptions {
    const { messageImages } = this.#deps;
    return {
      agentId: options.agentId,
      ...(options.compaction ? { compactionReason: options.compaction } : {}),
      // Read when a call ends: a turn begins before its agent session is open.
      findImage: (imageName, since) => this.imageFinder?.(imageName, since),
      ...(messageImages ? { saveImages: (toolCallId, images) => messageImages.save(this.sessionId, toolCallId, images) } : {}),
    };
  }

  /** A context reading that came with the turn's end rather than as an update. */
  #emitContext(turn: TurnState, context: NonNullable<TurnReport["context"]>): void {
    const size = context.model === undefined ? undefined : this.contextSizes.get(context.model);
    this.#emit({ type: "context-usage", data: { ...context, agent: turn.agentId, ...(size === undefined ? {} : { size }) } });
  }

  #recordUsage(turn: TurnState, report: TurnReport): void {
    if (this.parentDriven || (!report.tokens && turn.costUsd === null)) return;
    this.#deps.store.usage.record({
      sessionId: this.sessionId,
      agent: turn.agentId,
      model: turn.model,
      inputTokens: report.tokens?.input ?? 0,
      outputTokens: report.tokens?.output ?? 0,
      cachedTokens: report.tokens?.cacheRead ?? 0,
      costUsd: report.costUsd ?? this.#costSinceLastTurn(turn),
    });
  }

  /** The turn's share of the session's running total; null when the agent gave none, or its start isn't known. */
  #costSinceLastTurn(turn: TurnState): number | null {
    if (turn.costUsd === null) return null;
    const baseline = this.costBaseline;
    this.costBaseline = turn.costUsd;
    this.#deps.store.agentSessions.setCostTotal(this.sessionId, turn.agentId, turn.costUsd);
    if (baseline === undefined) return null;
    // A total below the baseline means the count started over: all of it is this turn's.
    return turn.costUsd >= baseline ? turn.costUsd - baseline : turn.costUsd;
  }

  #emit(event: TranscriptEvent): void {
    this.#deps.live.emit(this.sessionId, event);
    this.mirror?.(event);
  }
}
