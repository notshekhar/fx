/**
 * One thread's line to its agent session, open for as long as the session
 * is — not just while a turn runs.
 *
 * It has to outlive turns because the agent doesn't stop talking when a
 * prompt returns (measured with claude-agent-acp 0.118.1, 2026-12-18): a
 * background command's `terminal_exit` arrives minutes later, and when it
 * does Claude starts a turn of its own — reads the output, replies — with no
 * prompt from fx. So every update lands here, and the channel decides what it
 * is: part of the turn fx started, the start or end of a turn the agent
 * started, a shell's news, or session state (options, title, commands, cost).
 */
import type {
  PromptResponse,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionConfigOption,
  SessionUpdate,
} from "@agentclientprotocol/sdk";
import type { TranscriptEvent } from "@fx/transcript";

import { TurnTranslator } from "../acp/translate.js";
import type { Store } from "../store/index.js";
import type { PooledAgent, SessionListener } from "./agentPool.js";
import type { Approvals } from "./approvals.js";
import type { LiveSessions } from "./live.js";
import { ShellTracker } from "./shells.js";

/**
 * How long a turn the agent started may go quiet before fx calls it over.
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
  /** fx sent the prompt; false for a turn the agent started on its own. */
  readonly prompted: boolean;
  readonly translator: TurnTranslator;
  costUsd: number | null;
  /** The summary a compaction in this turn produced. */
  compactSummary: string | undefined;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
}

export interface ChannelDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly approvals: Approvals;
}

/** Updates that are a reply being written — the start of a turn when none is running. */
const TURN_CONTENT = new Set<SessionUpdate["sessionUpdate"]>([
  "agent_message_chunk",
  "agent_thought_chunk",
  "tool_call",
]);

export class SessionChannel implements SessionListener {
  readonly sessionId: string;
  readonly shells = new ShellTracker();
  /** The agent session this thread talks to, once one is open. */
  agentId: string | undefined;
  acpSessionId: string | undefined;
  pooled: PooledAgent | undefined;
  /** The session's config options, kept current by its updates. */
  options: readonly SessionConfigOption[] = [];
  readonly #deps: ChannelDeps;
  #turn: TurnState | undefined;

  constructor(sessionId: string, deps: ChannelDeps) {
    this.sessionId = sessionId;
    this.#deps = deps;
  }

  get running(): boolean {
    return this.#turn !== undefined;
  }

  /** A turn fx is about to prompt. The caller emits the user's message. */
  beginTurn(options: TurnOptions): void {
    this.#turn = this.#newTurn(options, true);
    this.#emit({ type: "session-running", data: { running: true } });
    this.#deps.live.status(this.sessionId, "running", true);
  }

  /** Closes the turn: settles its parts, records its cost, and says it stopped. */
  endTurn(response?: PromptResponse): { compactSummary?: string } {
    const turn = this.#turn;
    if (!turn) return {};
    this.#turn = undefined;
    clearTimeout(turn.idleTimer);
    for (const event of turn.translator.finish()) this.#emit(event);
    if (response || !turn.prompted) this.#emit({ type: "finish", data: {} });
    this.#recordUsage(turn, response);
    this.#emit({ type: "session-running", data: { running: false } });
    this.#deps.live.save(this.sessionId);
    this.#deps.live.status(this.sessionId, "running", false);
    return turn.compactSummary === undefined ? {} : { compactSummary: turn.compactSummary };
  }

  emitError(message: string): void {
    this.#emit({ type: "error", data: { message } });
  }

  update(update: SessionUpdate): void {
    if (this.shells.observe(update)) this.#emit({ type: "shells", data: { items: this.shells.list() } });
    this.#noteSessionState(update);
    const startsAgentTurn = !this.#turn && TURN_CONTENT.has(update.sessionUpdate) && this.agentId !== undefined;
    if (startsAgentTurn) this.#turn = this.#newTurn(this.#agentTurnOptions(), false);
    const turn = this.#turn;
    if (!turn) return;
    this.#feed(turn, update, startsAgentTurn);
    if (!turn.prompted) this.#watchAgentTurn(turn, update);
  }

  requestPermission(request: RequestPermissionRequest, signal: AbortSignal): Promise<RequestPermissionResponse> {
    return this.#deps.approvals.request(this.sessionId, request, signal);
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
      translator: new TurnTranslator(options.compaction ? { compactionReason: options.compaction } : {}),
      costUsd: null,
      compactSummary: undefined,
      idleTimer: undefined,
    };
  }

  #recordUsage(turn: TurnState, response: PromptResponse | undefined): void {
    const usage = (response as { usage?: Record<string, unknown> } | undefined)?.usage;
    if (!usage && turn.costUsd === null) return;
    const count = (key: string) => (typeof usage?.[key] === "number" ? (usage[key] as number) : 0);
    this.#deps.store.usage.record({
      sessionId: this.sessionId,
      agent: turn.agentId,
      model: turn.model,
      inputTokens: count("inputTokens"),
      outputTokens: count("outputTokens"),
      cachedTokens: count("cachedReadTokens"),
      costUsd: turn.costUsd,
    });
  }

  #emit(event: TranscriptEvent): void {
    this.#deps.live.emit(this.sessionId, event);
  }
}
