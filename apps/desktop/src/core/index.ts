/**
 * fx core: loop's RPC methods, answered by ACP agents and fx's own store.
 *
 * The renderer is loop's, and talks loop's protocol (`session.send`,
 * `session.event`, …). fx core speaks that protocol in-process, in the
 * Electron main process, so the renderer needs no fx-specific transport:
 * `call` answers a method, and every event goes out as a `notification`.
 */
import { EventEmitter } from "node:events";

import { imageFinderFor, withSavedImages } from "../acp/generatedImages.js";
import { kindOf, withAccounts } from "../agents/registry.js";
import { FX_SERVER_NAME } from "../mcp/host.js";
import { fxTools } from "../mcp/tools/index.js";
import type { FxTool } from "../mcp/protocol.js";
import type { Skills } from "../skills/index.js";
import type { ArtifactRow, Store } from "../store/index.js";
import { AgentPool, type ConnectAgent } from "./agentPool.js";
import { sessionMetaFor } from "./agentSettings.js";
import { Prompts } from "./prompts.js";
import { agentHandlers, type AgentHost } from "./handlers/agents.js";
import { artifactHandlers } from "./handlers/artifacts.js";
import { branchHandlers } from "./handlers/branches.js";
import { catalogHandlers } from "./handlers/catalog.js";
import { mcpHandlers } from "./handlers/mcp.js";
import { serverHandlers } from "./handlers/server.js";
import { importHandlers } from "./handlers/imports.js";
import { sessionHandlers } from "./handlers/sessions.js";
import { shellHandlers } from "./handlers/shells.js";
import { skillHandlers } from "./handlers/skills.js";
import type { CoreDeps, HandlerTable, Params } from "./handlers/table.js";
import { turnHandlers } from "./handlers/turns.js";
import { usageHandlers } from "./handlers/usage.js";
import { viewHandlers } from "./handlers/view.js";
import { LiveSessions, type LoadFill } from "./live.js";
import { threadMcpServers, type FxServerFor } from "./mcpServers.js";
import { SettingsCatalog } from "./settingsCatalog.js";
import { Subthreads } from "./subthreads.js";
import { Turns } from "./turns.js";

export interface FxCoreOptions {
  readonly store: Store;
  readonly connect: ConnectAgent;
  readonly homeCwd: string;
  readonly log?: (line: string) => void;
  readonly now?: () => number;
  /** How long an unused agent adapter keeps running; AGENT_IDLE_MS by default. */
  readonly agentIdleMs?: number;
  /** How long a stopped turn waits for its agent to end it (core/turns.ts). */
  readonly stopGraceMs?: number;
  /** Settings → Agents: installing, updating and signing in to agents. */
  readonly agents?: Omit<AgentHost, "changed">;
  /** Settings → Skills; agents get no skills from fx without it. */
  readonly skills?: Skills;
  /** fx's own MCP server entry for a thread (mcp/host.ts); agents get none without it. */
  readonly fxServerFor?: FxServerFor;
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
  readonly #tools: readonly FxTool[];

  constructor(options: FxCoreOptions) {
    super();
    const log = options.log ?? ((line: string) => console.error(line));
    this.#store = options.store;
    this.#live = new LiveSessions(
      options.store,
      (method, params) => this.emit("notification", { method, params }),
      options.now,
      savedImageFill(options.store, options.agents?.env),
    );
    // Subthreads, the turn runner and the pool need each other: a child's
    // turn end tells its parent, which runs a turn; an agent with a turn or
    // shell running is never stopped for being idle. `busy` is only asked
    // once the idle clock runs out, long after `turns` exists.
    let subthreads: Subthreads | undefined;
    this.#pool = new AgentPool(options.connect, {
      log: (agentId, line) => log(`[${agentId}] ${line}`),
      busy: (agentId) => turns.busyOn(agentId),
      ...(options.agentIdleMs !== undefined ? { idleMs: options.agentIdleMs } : {}),
    });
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
    const notify = (method: string, params: unknown) => this.emit("notification", { method, params });
    const { skills } = options;
    const kind = (agentId: string) => kindOf(options.store.settings, agentId);
    const sessionMeta = (agentId: string) =>
      sessionMetaFor(kind(agentId), options.store.settings, skills?.setup(kind(agentId)));
    const turns = new Turns({
      store: options.store,
      live: this.#live,
      pool: this.#pool,
      prompts,
      sessionMeta,
      ...(skills ? { skillNames: (agentId: string, cwd: string) => skills.names(kind(agentId), cwd) } : {}),
      mcpServers: threadMcpServers(options.store, options.fxServerFor),
      onTurnEnd: (sessionId) => subthreads?.turnEnded(sessionId),
      ...(options.agents ? { agentEnv: options.agents.env } : {}),
      ...(options.now ? { now: options.now } : {}),
      ...(options.stopGraceMs === undefined ? {} : { stopGraceMs: options.stopGraceMs }),
    });
    subthreads = new Subthreads({ store: options.store, live: this.#live, turns, ...(options.now ? { now: options.now } : {}) });
    const settingsCatalog = new SettingsCatalog({
      settings: options.store.settings,
      // Settings read at launch need a fresh adapter; one busy with a turn
      // picks the change up the next time it starts.
      agentSettingChanged: async (agentId) => {
        await Promise.all(withAccounts(options.store.settings, agentId).map((id) => this.#pool.retireUnlessBusy(id)));
      },
      applyClientSetting: (key, value) => notify("clientSettings.apply", { key, value }),
    });
    const deps: CoreDeps = {
      store: options.store,
      live: this.#live,
      prompts,
      pool: this.#pool,
      turns,
      homeCwd: options.homeCwd,
      settingsCatalog,
      sessionMeta,
      ...(skills ? { skills } : {}),
    };
    this.#tools = fxTools({
      store: options.store,
      subthreads,
      running: (sessionId) => turns.running(sessionId),
      settings: settingsCatalog,
      artifactChanged: (artifact: ArtifactRow) => notify("artifact.changed", { sessionId: artifact.sessionId, artifact }),
    });
    this.#handlers = {
      ...serverHandlers(deps, () => Object.keys(this.#handlers)),
      ...catalogHandlers(deps),
      ...sessionHandlers(deps),
      ...importHandlers(deps),
      ...branchHandlers(deps),
      ...artifactHandlers(deps),
      ...mcpHandlers(deps, () => ({
        name: FX_SERVER_NAME,
        tools: this.#tools.map(({ name, description }) => ({ name, description })),
      })),
      ...viewHandlers(deps),
      ...turnHandlers(deps),
      ...shellHandlers(deps),
      ...usageHandlers(deps),
      ...skillHandlers(deps),
      ...(options.agents ? agentHandlers(deps, { ...options.agents, changed: agentsChanged }) : {}),
    };
  }

  /** The tools fx's MCP server offers every thread's agent. */
  get mcpTools(): readonly FxTool[] {
    return this.#tools;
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

/**
 * Fills in the images an agent saved without reporting them (generatedImages.ts),
 * for threads stored before fx looked for the file.
 */
function savedImageFill(store: Store, env: ((agentId: string) => NodeJS.ProcessEnv) | undefined): LoadFill {
  return (row, messages) => {
    if (!row.acpAgent || !row.acpSession) return messages.slice();
    const find = imageFinderFor(kindOf(store.settings, row.acpAgent), env?.(row.acpAgent) ?? process.env, row.acpSession);
    return find ? withSavedImages(messages, find) : messages.slice();
  };
}
