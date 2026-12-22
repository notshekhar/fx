/**
 * One running adapter per agent, started on first use, started again after
 * it dies, and stopped once it has sat idle for a while.
 *
 * An idle adapter is not free: Claude's is a node process plus the `claude`
 * binary, Codex's a node process plus `codex app-server` — measured 2026-12-18
 * at ~300 MB for three idle agents, 40% of oren's whole footprint. A stopped
 * adapter costs one cold start (a second or two) on the next turn, which
 * re-opens its session the way it does after a crash.
 *
 * A single adapter hosts every session of its agent, so what it sends back
 * is routed by the agent's session id to whichever oren session owns it. A
 * session the adapter announces that nobody owns (a stray update after a
 * session was deleted) is dropped, and its permission questions answered
 * "cancelled" so the agent is never left waiting.
 */
import type {
  CreateElicitationRequest,
  CreateElicitationResponse,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionUpdate,
} from "@agentclientprotocol/sdk";
import type { AuthStatusResponse } from "@agentclientprotocol/sdk";
import type { QuotaPool } from "@agentclientprotocol/sdk/unstable";

import type { Agent, AgentCredential, AgentEvents } from "../acp/connection.js";

/** Whoever owns an agent session: the running turn, usually. */
export interface SessionListener {
  update(update: SessionUpdate): void;
  requestPermission(request: RequestPermissionRequest, signal: AbortSignal): Promise<RequestPermissionResponse>;
  elicit(request: CreateElicitationRequest, signal: AbortSignal): Promise<CreateElicitationResponse>;
  completeElicitation(elicitationId: string): void;
  /** An update on the agent's own extension method (AgentEvents.agentUpdate). */
  agentUpdate?(update: Record<string, unknown>): void;
}

/**
 * Whoever handles what an agent asks outside any session — a sign-in's
 * link or form — and hears that its sign-in changed: Settings → Agents.
 */
export interface AgentListener {
  elicit(agentId: string, request: CreateElicitationRequest, signal: AbortSignal): Promise<CreateElicitationResponse>;
  changed(agentId: string): void;
}

export type ConnectAgent = (agentId: string, events: AgentEvents) => Promise<Agent>;

export interface PooledAgent {
  readonly agent: Agent;
  /** Agent sessions this process has opened; a restarted adapter has none. */
  readonly opened: Set<string>;
}

/** An agent's plan usage as it last reported it. */
export interface QuotaSnapshot {
  readonly pools: readonly QuotaPool[];
  readonly checkedAt: number;
}

/**
 * How long an adapter may sit unused before it is stopped. Long enough that
 * a person reading a reply and typing the next message keeps a warm agent;
 * short enough that an agent tried once and left doesn't hold its memory
 * all day.
 */
export const AGENT_IDLE_MS = 10 * 60_000;

export interface AgentPoolOptions {
  readonly log: (agentId: string, line: string) => void;
  /** Whether oren is using the agent outside the pool's sight: a turn or a background shell. */
  readonly busy?: (agentId: string) => boolean;
  readonly idleMs?: number;
}

export class AgentPool {
  readonly #connect: ConnectAgent;
  readonly #log: (agentId: string, line: string) => void;
  readonly #busy: (agentId: string) => boolean;
  readonly #idleMs: number;
  readonly #agents = new Map<string, Promise<PooledAgent>>();
  /** Running adapters whose build or settings have been replaced; each stops once nothing uses it. */
  readonly #outdated = new Set<string>();
  /** Adapters started for one reading (`withOwnAdapter`), outside `#agents`. */
  readonly #own = new Set<Agent>();
  readonly #idleTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Permission questions and forms the agent is waiting on an answer to. */
  readonly #waiting = new Map<string, number>();
  readonly #listeners = new Map<string, SessionListener>();
  readonly #quota = new Map<string, QuotaSnapshot>();
  readonly #auth = new Map<string, AuthStatusResponse>();
  readonly #credentials = new Map<string, AgentCredential>();
  #agentListener: AgentListener | undefined;

  constructor(connect: ConnectAgent, options: AgentPoolOptions) {
    this.#connect = connect;
    this.#log = options.log;
    this.#busy = options.busy ?? (() => false);
    this.#idleMs = options.idleMs ?? AGENT_IDLE_MS;
  }

  get(agentId: string): Promise<PooledAgent> {
    this.#touch(agentId);
    const existing = this.#agents.get(agentId);
    if (existing) return existing;
    const started = this.#connect(agentId, this.#events(agentId)).then((agent) => ({ agent, opened: new Set<string>() }));
    this.#agents.set(agentId, started);
    // Forget exactly this one when it fails to start or later dies — not a
    // newer adapter that has replaced it — so the next turn starts afresh.
    const forget = () => {
      if (this.#agents.get(agentId) !== started) return;
      this.#agents.delete(agentId);
      this.#outdated.delete(agentId);
      this.#clearIdle(agentId);
    };
    started.then(
      ({ agent }) =>
        agent.closed.then(() => {
          forget();
          this.#log(agentId, "adapter exited; it starts again on the next turn");
        }),
      forget,
    );
    return started;
  }

  /**
   * Runs `use` on an adapter started for it alone and stopped after. A
   * running adapter may still be the build from before an update; this one is
   * always what is installed now, and leaves nothing behind in memory.
   */
  async withOwnAdapter<T>(agentId: string, use: (agent: Agent) => Promise<T>, timeoutMs: number): Promise<T> {
    const agent = await this.#connect(agentId, this.#events(agentId));
    this.#own.add(agent);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("The agent took too long to answer")), timeoutMs);
    });
    try {
      return await Promise.race([use(agent), timeout]);
    } finally {
      clearTimeout(timer);
      this.#own.delete(agent);
      agent.close();
    }
  }

  listen(acpSessionId: string, listener: SessionListener): void {
    this.#listeners.set(acpSessionId, listener);
  }

  unlisten(acpSessionId: string, listener: SessionListener): void {
    if (this.#listeners.get(acpSessionId) === listener) this.#listeners.delete(acpSessionId);
  }

  /**
   * The agent's plan usage, asked of its adapter — started if need be, which
   * costs nothing: it is a status read, not a prompt. A failed read keeps the
   * last answer. An empty answer is kept too: Claude gives none for a login
   * without the profile scope (measured: a long-lived `setup-token` login
   * reports `rate_limits_available: false`), and the page says so.
   */
  async quota(agentId: string): Promise<QuotaSnapshot | undefined> {
    try {
      const { agent } = await this.get(agentId);
      this.#quota.set(agentId, { pools: await agent.quotaStatus(), checkedAt: Date.now() });
    } catch {
      // Keep the last good answer; a failed read is not "no usage".
    }
    return this.#quota.get(agentId);
  }

  /** The agent's plan usage as it last reported it, without asking again. */
  lastQuota(agentId: string): QuotaSnapshot | undefined {
    return this.#quota.get(agentId);
  }

  setAgentListener(listener: AgentListener): void {
    this.#agentListener = listener;
  }

  /** The agent's sign-in as it last reported it (`auth/status` or `auth/status_update`). */
  lastAuth(agentId: string): AuthStatusResponse | undefined {
    return this.#auth.get(agentId);
  }

  /** How the agent reaches its model, as its adapter last said (`_auth/status_update`). */
  lastCredential(agentId: string): AgentCredential | undefined {
    return this.#credentials.get(agentId);
  }

  rememberAuth(agentId: string, status: AuthStatusResponse | undefined): void {
    if (status) this.#auth.set(agentId, status);
    else this.#auth.delete(agentId);
  }

  /** Whether the agent's adapter is running (started and not yet exited). */
  isRunning(agentId: string): boolean {
    return this.#agents.has(agentId);
  }

  /** Stops the agent's adapter so the next turn starts it with fresh settings. */
  async retire(agentId: string): Promise<void> {
    const running = this.#agents.get(agentId);
    this.#agents.delete(agentId);
    this.#outdated.delete(agentId);
    this.#clearIdle(agentId);
    if (running) (await running.catch(() => undefined))?.agent.close();
  }

  /**
   * Restarts the agent so its next session starts with fresh settings —
   * unless stopping it now would cut off a turn or a background shell; then
   * it is marked outdated, and `retireOutdated` stops it when that is over.
   */
  async retireUnlessBusy(agentId: string): Promise<void> {
    if (!this.#busy(agentId)) await this.retire(agentId);
    else if (this.#agents.has(agentId)) this.#outdated.add(agentId);
  }

  /** Stops the outdated adapters nothing uses any more: called as each turn ends. */
  async retireOutdated(): Promise<void> {
    await Promise.all([...this.#outdated].map((agentId) => this.retireUnlessBusy(agentId)));
  }

  /** Whether the running adapter is one a newer build or settings have replaced. */
  isOutdated(agentId: string): boolean {
    return this.#outdated.has(agentId);
  }

  async stopAll(): Promise<void> {
    const agents = await Promise.allSettled(this.#agents.values());
    this.#agents.clear();
    for (const agent of this.#own) agent.close();
    for (const agentId of [...this.#idleTimers.keys()]) this.#clearIdle(agentId);
    for (const result of agents) if (result.status === "fulfilled") result.value.agent.close();
  }

  /** Restarts the agent's idle clock: anything it says or is asked counts as use. */
  #touch(agentId: string): void {
    this.#clearIdle(agentId);
    const timer = setTimeout(() => void this.#stopIfIdle(agentId), this.#idleMs);
    // The clock alone must never keep oren running.
    timer.unref?.();
    this.#idleTimers.set(agentId, timer);
  }

  #clearIdle(agentId: string): void {
    clearTimeout(this.#idleTimers.get(agentId));
    this.#idleTimers.delete(agentId);
  }

  async #stopIfIdle(agentId: string): Promise<void> {
    this.#idleTimers.delete(agentId);
    if (!this.#agents.has(agentId)) return;
    if (this.#busy(agentId) || (this.#waiting.get(agentId) ?? 0) > 0) {
      this.#touch(agentId);
      return;
    }
    this.#log(agentId, `idle for ${Math.round(this.#idleMs / 60_000)} min; stopped until the next turn`);
    await this.retire(agentId);
  }

  /** Holds the idle clock while the agent waits on an answer from the person. */
  async #awaitAnswer<T>(agentId: string, answer: Promise<T>): Promise<T> {
    this.#waiting.set(agentId, (this.#waiting.get(agentId) ?? 0) + 1);
    try {
      return await answer;
    } finally {
      this.#waiting.set(agentId, (this.#waiting.get(agentId) ?? 1) - 1);
      this.#touch(agentId);
    }
  }

  #events(agentId: string): AgentEvents {
    return {
      update: (notification) => {
        this.#touch(agentId);
        this.#listeners.get(notification.sessionId)?.update(notification.update);
      },
      agentUpdate: (sessionId, update) => {
        this.#touch(agentId);
        this.#listeners.get(sessionId)?.agentUpdate?.(update);
      },
      requestPermission: (request, signal) =>
        this.#awaitAnswer(
          agentId,
          this.#listeners.get(request.sessionId)?.requestPermission(request, signal) ??
            Promise.resolve({ outcome: { outcome: "cancelled" } }),
        ),
      // Scoped to a session (a question mid-turn) or to no session at all (a
      // sign-in before one opens): the latter has no thread to show it in.
      elicit: (request, signal) => {
        const sessionId = (request as { sessionId?: unknown }).sessionId;
        const answer =
          typeof sessionId !== "string"
            ? this.#agentListener?.elicit(agentId, request, signal)
            : this.#listeners.get(sessionId)?.elicit(request, signal);
        return this.#awaitAnswer<CreateElicitationResponse>(agentId, answer ?? Promise.resolve({ action: "cancel" }));
      },
      completeElicitation: (elicitationId) => {
        for (const listener of this.#listeners.values()) listener.completeElicitation(elicitationId);
      },
      quota: (pools) => this.#quota.set(agentId, { pools, checkedAt: Date.now() }),
      credential: (status) => {
        this.#credentials.set(agentId, status);
        this.#agentListener?.changed(agentId);
      },
      authStatus: (status) => {
        this.#auth.set(agentId, status);
        this.#agentListener?.changed(agentId);
      },
      log: (line) => this.#log(agentId, line),
    };
  }
}
