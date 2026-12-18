/**
 * Running a turn: the person's message to the agent and everything the
 * agent does until it stops.
 *
 * begin → open the agent's session → set its mode, model and thinking →
 * prompt → end. The updates themselves flow through the thread's channel
 * (channel.ts), which also carries what the agent does between turns.
 */
import { randomUUID } from "node:crypto";

import type { ContentBlock, PromptResponse } from "@agentclientprotocol/sdk";

import type { Store } from "../store/index.js";
import { changesFor, settingsKey, splitModelId } from "./agentOptions.js";
import type { AgentPool } from "./agentPool.js";
import { sessionMetaFor } from "./agentSettings.js";
import type { Approvals } from "./approvals.js";
import { SessionChannel, type TurnOptions } from "./channel.js";
import type { LiveSessions } from "./live.js";

export interface SendParams {
  readonly sessionId: string;
  readonly input: string;
  readonly images?: readonly { data: string; mediaType: string }[];
  /** `<agent>/<model>`; the thread's last choice when absent. */
  readonly model?: string;
  readonly thinking?: string;
  /** An agent mode id (Claude's `plan`, Codex's `read-only`…). */
  readonly mode?: string;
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
  readonly approvals: Approvals;
  readonly now?: () => number;
}

/** What a turn does beyond the shared begin/open/end. */
interface TurnSteps {
  /** Runs right after the turn begins, before anything that can fail. */
  readonly begin?: () => void;
  readonly prompt: (channel: SessionChannel) => Promise<PromptResponse>;
}

/** The slash command both agents compact with. */
const COMPACT_COMMAND = "/compact";

export class Turns {
  readonly #deps: TurnDeps;
  readonly #now: () => number;
  readonly #channels = new Map<string, SessionChannel>();

  constructor(deps: TurnDeps) {
    this.#deps = deps;
    this.#now = deps.now ?? Date.now;
  }

  running(sessionId: string): boolean {
    return this.#channels.get(sessionId)?.running === true;
  }

  /** Whether any thread is mid-turn on `agentId`. */
  runningOn(agentId: string): boolean {
    return [...this.#channels.values()].some((channel) => channel.running && channel.agentId === agentId);
  }

  /** The thread's channel, if it has talked to an agent since fx started. */
  channel(sessionId: string): SessionChannel | undefined {
    return this.#channels.get(sessionId);
  }

  /** Starts a turn and returns at once; the turn streams as events. */
  start(params: SendParams): void {
    const claimed = this.#claim(params.sessionId, params.model);
    // `/compact` typed in the composer is the person asking: it draws as manual.
    const turn = isCompactCommand(params.input) ? { ...claimed, compaction: "manual" as const } : claimed;
    void this.#run(params.sessionId, turn, {
      begin: () => this.#noteUserMessage(params),
      prompt: async (channel) => {
        await this.#configure(channel, turn.model, params);
        return channel.pooled!.agent.prompt(channel.acpSessionId!, promptBlocks(params));
      },
    });
  }

  /** Runs the agent's own `/compact` as a turn of its own, and answers with its summary. */
  async compact(sessionId: string): Promise<CompactResult> {
    const turn = { ...this.#claim(sessionId, undefined), compaction: "manual" as const };
    const summary = await this.#run(sessionId, turn, {
      prompt: (channel) => channel.pooled!.agent.prompt(channel.acpSessionId!, [{ type: "text", text: COMPACT_COMMAND }]),
    });
    return { summary: summary ?? "", cutAt: 0, tokensBefore: 0, tokensAfter: 0 };
  }

  async cancel(sessionId: string): Promise<void> {
    const channel = this.#channels.get(sessionId);
    if (!channel?.running) return;
    this.#deps.approvals.cancelSession(sessionId);
    if (channel.pooled && channel.acpSessionId) await channel.pooled.agent.cancel(channel.acpSessionId);
  }

  /** Forgets a deleted thread's channel. */
  forget(sessionId: string): void {
    const channel = this.#channels.get(sessionId);
    if (channel?.acpSessionId) this.#deps.pool.unlisten(channel.acpSessionId, channel);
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
    this.#deps.store.sessions.setLastModel(sessionId, turn.agentId, turn.model);
    channel.beginTurn(turn);
    steps.begin?.();
    let response: PromptResponse | undefined;
    try {
      await this.#open(channel, turn.agentId);
      response = await steps.prompt(channel);
    } catch (error) {
      channel.emitError(error instanceof Error ? error.message : String(error));
    }
    return channel.endTurn(response).compactSummary;
  }

  #noteUserMessage(params: SendParams): void {
    this.#deps.store.sessions.noteFirstUserMessage(params.sessionId, params.input);
    this.#deps.live.emit(params.sessionId, {
      type: "user-message",
      data: { id: randomUUID(), text: params.input, ts: this.#now() },
    });
  }

  #channelFor(sessionId: string): SessionChannel {
    let channel = this.#channels.get(sessionId);
    if (!channel) {
      channel = new SessionChannel(sessionId, this.#deps);
      this.#channels.set(sessionId, channel);
    }
    return channel;
  }

  /**
   * The agent's session for this thread: the one it already has when the
   * same agent ran the last turn, re-opened if the adapter has restarted
   * since, or a new one — the first turn, or the person switched agents.
   */
  async #open(channel: SessionChannel, agentId: string): Promise<void> {
    const { sessions, settings } = this.#deps.store;
    const row = sessions.get(channel.sessionId)!;
    const pooled = await this.#deps.pool.get(agentId);
    const previous = row.acpSession;
    const sameAgent = previous !== null && row.acpAgent === agentId;
    if (sameAgent && pooled.opened.has(previous) && channel.pooled === pooled) return;
    const meta = sessionMetaFor(agentId, settings);
    const opened = sameAgent
      ? await pooled.agent.reopenSession(previous, row.cwd, meta).catch(() => pooled.agent.newSession(row.cwd, meta))
      : await pooled.agent.newSession(row.cwd, meta);
    pooled.opened.add(opened.sessionId);
    if (channel.acpSessionId) this.#deps.pool.unlisten(channel.acpSessionId, channel);
    Object.assign(channel, { agentId, acpSessionId: opened.sessionId, pooled, options: opened.configOptions });
    this.#deps.pool.listen(opened.sessionId, channel);
    // The picker's list comes only from a freshly opened session: after a
    // switch, Codex reports a shorter model list (measured: 6.1 Sol dropped
    // out once 5.6 Luna was set), which would hide models from the picker.
    if (opened.configOptions.length) settings.set(settingsKey(agentId), opened.configOptions);
    sessions.setAcpSession(channel.sessionId, agentId, opened.sessionId);
  }

  /** Mode and model first: the thinking levels on offer can depend on the model. */
  async #configure(channel: SessionChannel, model: string, params: SendParams): Promise<void> {
    const { agent } = channel.pooled!;
    const acpSessionId = channel.acpSessionId!;
    for (const step of [{ model, mode: params.mode }, { model, thinking: params.thinking }]) {
      for (const change of changesFor(channel.options, step)) {
        channel.options = await agent.setConfigOption(acpSessionId, change.configId, change.value);
      }
    }
  }
}

function isCompactCommand(input: string): boolean {
  const text = input.trim();
  return text === COMPACT_COMMAND || text.startsWith(`${COMPACT_COMMAND} `);
}

function promptBlocks(params: SendParams): ContentBlock[] {
  const images: ContentBlock[] = (params.images ?? []).map((image) => ({
    type: "image",
    data: image.data,
    mimeType: image.mediaType,
  }));
  return [...images, { type: "text", text: params.input }];
}
