/**
 * One running adapter per agent, started on first use and started again
 * after it dies.
 *
 * A single adapter hosts every session of its agent, so what it sends back
 * is routed by the agent's session id to whichever fx session owns it. A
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

export class AgentPool {
  readonly #connect: ConnectAgent;
  readonly #log: (agentId: string, line: string) => void;
  readonly #agents = new Map<string, Promise<PooledAgent>>();
  readonly #listeners = new Map<string, SessionListener>();
  readonly #quota = new Map<string, QuotaSnapshot>();
  readonly #auth = new Map<string, AuthStatusResponse>();
  readonly #credentials = new Map<string, AgentCredential>();
  #agentListener: AgentListener | undefined;

  constructor(connect: ConnectAgent, log: (agentId: string, line: string) => void) {
    this.#connect = connect;
    this.#log = log;
  }

  get(agentId: string): Promise<PooledAgent> {
    const existing = this.#agents.get(agentId);
    if (existing) return existing;
    const started = this.#connect(agentId, this.#events(agentId)).then((agent) => ({ agent, opened: new Set<string>() }));
    this.#agents.set(agentId, started);
    // Forget exactly this one when it fails to start or later dies — not a
    // newer adapter that has replaced it — so the next turn starts afresh.
    const forget = () => {
      if (this.#agents.get(agentId) === started) this.#agents.delete(agentId);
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
    if (running) (await running.catch(() => undefined))?.agent.close();
  }

  async stopAll(): Promise<void> {
    const agents = await Promise.allSettled(this.#agents.values());
    this.#agents.clear();
    for (const result of agents) if (result.status === "fulfilled") result.value.agent.close();
  }

  #events(agentId: string): AgentEvents {
    return {
      update: (notification) => this.#listeners.get(notification.sessionId)?.update(notification.update),
      requestPermission: (request, signal) =>
        this.#listeners.get(request.sessionId)?.requestPermission(request, signal) ??
        Promise.resolve({ outcome: { outcome: "cancelled" } }),
      // Scoped to a session (a question mid-turn) or to no session at all (a
      // sign-in before one opens): the latter has no thread to show it in.
      elicit: (request, signal) => {
        const sessionId = (request as { sessionId?: unknown }).sessionId;
        if (typeof sessionId !== "string") {
          return this.#agentListener?.elicit(agentId, request, signal) ?? Promise.resolve({ action: "cancel" as const });
        }
        return this.#listeners.get(sessionId)?.elicit(request, signal) ?? Promise.resolve({ action: "cancel" as const });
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
