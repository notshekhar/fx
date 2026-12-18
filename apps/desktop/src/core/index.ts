/**
 * fx core: loop's RPC methods, answered by ACP agents and fx's own store.
 *
 * The renderer is loop's, and talks loop's protocol (`session.send`,
 * `session.event`, …). fx core speaks that protocol in-process, in the
 * Electron main process, so the renderer needs no fx-specific transport:
 * `call` answers a method, and every event goes out as a `notification`.
 */
import { EventEmitter } from "node:events";

import type { Store } from "../store/index.js";
import { AgentPool, type ConnectAgent } from "./agentPool.js";
import { Prompts } from "./prompts.js";
import { agentHandlers, type AgentHost } from "./handlers/agents.js";
import { catalogHandlers } from "./handlers/catalog.js";
import { serverHandlers } from "./handlers/server.js";
import { sessionHandlers } from "./handlers/sessions.js";
import { shellHandlers } from "./handlers/shells.js";
import type { CoreDeps, HandlerTable, Params } from "./handlers/table.js";
import { turnHandlers } from "./handlers/turns.js";
import { usageHandlers } from "./handlers/usage.js";
import { viewHandlers } from "./handlers/view.js";
import { LiveSessions } from "./live.js";
import { Turns } from "./turns.js";

export interface FxCoreOptions {
  readonly store: Store;
  readonly connect: ConnectAgent;
  readonly homeCwd: string;
  readonly log?: (line: string) => void;
  readonly now?: () => number;
  /** Settings → Agents: installing, updating and signing in to agents. */
  readonly agents?: Omit<AgentHost, "changed">;
}

/** A sign-in's prompts belong to no thread; they go to Settings → Agents under this id. */
export function agentPromptSession(agentId: string): string {
  return `agent:${agentId}`;
}

export interface Notification {
  readonly method: string;
  readonly params: unknown;
}

export class FxCore extends EventEmitter<{ notification: [Notification] }> {
  readonly #store: Store;
  readonly #live: LiveSessions;
  readonly #pool: AgentPool;
  readonly #handlers: HandlerTable;

  constructor(options: FxCoreOptions) {
    super();
    const log = options.log ?? ((line: string) => console.error(line));
    this.#store = options.store;
    this.#live = new LiveSessions(options.store, (method, params) => this.emit("notification", { method, params }), options.now);
    this.#pool = new AgentPool(options.connect, (agentId, line) => log(`[${agentId}] ${line}`));
    const prompts = new Prompts((sessionId, event) => {
      if (sessionId.startsWith("agent:")) this.emit("notification", { method: "agents.event", params: { sessionId, part: event } });
      else this.#live.emit(sessionId, event);
    });
    const agentsChanged = (agentId: string) =>
      this.emit("notification", { method: "agents.changed", params: { agentId } });
    this.#pool.setAgentListener({
      elicit: (agentId, request, signal) => prompts.elicit(agentPromptSession(agentId), request, signal, agentId),
      changed: agentsChanged,
    });
    const deps: CoreDeps = {
      store: options.store,
      live: this.#live,
      prompts,
      pool: this.#pool,
      turns: new Turns({ store: options.store, live: this.#live, pool: this.#pool, prompts, ...(options.now ? { now: options.now } : {}) }),
      homeCwd: options.homeCwd,
    };
    this.#handlers = {
      ...serverHandlers(deps, () => Object.keys(this.#handlers)),
      ...catalogHandlers(deps),
      ...sessionHandlers(deps),
      ...viewHandlers(deps),
      ...turnHandlers(deps),
      ...shellHandlers(deps),
      ...usageHandlers(deps),
      ...(options.agents ? agentHandlers(deps, { ...options.agents, changed: agentsChanged }) : {}),
    };
  }

  /** Errors use loop's wording: the renderer matches "Method not found" and "Unknown sessionId". */
  async call(method: string, params: unknown): Promise<unknown> {
    const handler = this.#handlers[method];
    if (!handler) throw new Error(`Method not found: ${method}`);
    return handler((params ?? {}) as Params);
  }

  /** Saves what is pending, stops every agent and closes the database. */
  async stop(): Promise<void> {
    this.#live.flush();
    await this.#pool.stopAll();
    this.#store.db.close();
  }
}
