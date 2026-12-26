/**
 * oren core: loop's RPC methods, answered by ACP agents and oren's own store.
 *
 * The renderer is loop's, and talks loop's protocol (`session.send`,
 * `session.event`, …). oren core speaks that protocol in-process, in the
 * Electron main process, so the renderer needs no oren-specific transport:
 * `call` answers a method, and every event goes out as a `notification`.
 */
import { EventEmitter } from "node:events";
import { homedir } from "node:os";
import { join } from "node:path";

import { imageFinderFor, withSavedImages } from "../acp/generatedImages.js";
import { Apis } from "../apis/index.js";
import { Automation } from "../automation/index.js";
import type { Clock } from "../automation/scheduler.js";
import type { SessionStatus } from "../automation/threads.js";
import { kindOf, withAccounts } from "../agents/registry.js";
import { Databases } from "../databases/index.js";
import { databaseDrivers } from "../databases/drivers.js";
import { DatabaseSessions } from "../databases/sessions.js";
import type { DeviceService } from "../devices/service.js";
import { OREN_SERVER_NAME } from "../mcp/host.js";
import { orenTools } from "../mcp/tools/index.js";
import type { OrenTool } from "../mcp/protocol.js";
import type { Skills } from "../skills/index.js";
import type { ArtifactRow, Store } from "../store/index.js";
import { AgentPool, type ConnectAgent } from "./agentPool.js";
import { sessionMetaFor } from "./agentSettings.js";
import { promptContext } from "./contextMentions.js";
import { GoalRunner } from "./goals.js";
import { Prompts } from "./prompts.js";
import { agentHandlers, type AgentHost } from "./handlers/agents.js";
import { apiHandlers } from "./handlers/apis.js";
import { artifactHandlers } from "./handlers/artifacts.js";
import { automationHandlers } from "./handlers/automation.js";
import { branchHandlers } from "./handlers/branches.js";
import { checkpointHandlers } from "./handlers/checkpoints.js";
import { catalogHandlers } from "./handlers/catalog.js";
import { databasePanelHandlers } from "./handlers/databasePanel.js";
import { databaseHandlers } from "./handlers/databases.js";
import { deviceHandlers } from "./handlers/devices.js";
import { exportHandlers } from "./handlers/export.js";
import { keybindingHandlers } from "./handlers/keybindings.js";
import { mcpHandlers } from "./handlers/mcp.js";
import { serverHandlers } from "./handlers/server.js";
import { importHandlers } from "./handlers/imports.js";
import { sessionHandlers } from "./handlers/sessions.js";
import { shellHandlers } from "./handlers/shells.js";
import { skillHandlers } from "./handlers/skills.js";
import { terminalRunHandlers } from "./handlers/terminalRuns.js";
import { threadMoveHandlers } from "./handlers/threadMove.js";
import { threadStateHandlers } from "./handlers/threadState.js";
import type { CoreDeps, HandlerTable, Params } from "./handlers/table.js";
import { turnHandlers } from "./handlers/turns.js";
import { usageHandlers } from "./handlers/usage.js";
import { viewHandlers } from "./handlers/view.js";
import { worktreeHandlers } from "./handlers/worktrees.js";
import { OptionsReader } from "./knownOptions.js";
import { LiveSessions, type LoadFill } from "./live.js";
import { MessageImages } from "./messageImages.js";
import { threadMcpServers, type OrenServerFor } from "./mcpServers.js";
import { type AppSetting, SettingsCatalog } from "./settingsCatalog.js";
import { Subthreads } from "./subthreads.js";
import { setThreadArchived } from "./threadArchive.js";
import { TurnCheckpoints } from "./turnCheckpoints.js";
import { TurnRecovery } from "./turnRecovery.js";
import { Turns, type TurnEnd } from "./turns.js";

export interface OrenCoreOptions {
  readonly store: Store;
  readonly connect: ConnectAgent;
  readonly homeCwd: string;
  readonly log?: (line: string) => void;
  readonly now?: () => number;
  /** How long an unused agent adapter keeps running; AGENT_IDLE_MS by default. */
  readonly agentIdleMs?: number;
  /** How long an unused thread stays in memory (core/live.ts). */
  readonly threadIdleMs?: number;
  /** How long a stopped turn waits for its agent to end it (core/turns.ts). */
  readonly stopGraceMs?: number;
  /** Settings → Agents: installing, updating and signing in to agents. */
  readonly agents?: Omit<AgentHost, "changed">;
  /** Settings → Skills; agents get no skills from oren without it. */
  readonly skills?: Skills;
  /** oren's own MCP server entry for a thread (mcp/host.ts); agents get none without it. */
  readonly orenServerFor?: OrenServerFor;
  /** Where new worktrees go unless Settings → Worktrees moves them (`~/.oren/worktrees`). */
  readonly worktreesRoot: string;
  /** The script SQLite files are opened with (databases/sqliteWorker.ts); none can be without it. */
  readonly sqliteWorker?: string;
  /** The script API collections' scripts run in (apis/scriptWorker.ts); none can run without it. */
  readonly apiScriptWorker?: string;
  /** Moves a file to the system's Trash; the API panel deletes nothing without it. */
  readonly trash?: (path: string) => Promise<void>;
  /** Where a downloaded thread is saved; `~/Downloads` by default. */
  readonly downloadsDir?: string;
  /** Where the images sent with messages are kept (`~/.oren/attachments`). */
  readonly attachmentsRoot: string;
  /** The scheduler's time and timers; the system clock by default. */
  readonly clock?: Clock;
  /** The Device panel and the agents' device tools; neither exists without it. */
  readonly devices?: DeviceService;
  /** Settings the desktop shell keeps, for oren's settings tools. */
  readonly appSettings?: readonly AppSetting[];
}

/** A sign-in's prompts belong to no thread; they go to Settings → Agents under this id. */
export function agentPromptSession(agentId: string): string {
  return `agent:${agentId}`;
}

export function isAgentPromptSession(sessionId: string): boolean {
  return sessionId.startsWith("agent:");
}

export interface Notification {
  readonly method: string;
  readonly params: unknown;
}

export class OrenCore extends EventEmitter<{ notification: [Notification] }> {
  readonly #store: Store;
  readonly #live: LiveSessions;
  readonly #pool: AgentPool;
  readonly #handlers: HandlerTable;
  readonly #tools: readonly OrenTool[];
  readonly #recovery: TurnRecovery;
  readonly #automation: Automation;
  /** The database panel's connections; the agents' are their own (databases/index.ts). */
  readonly #databaseSessions: DatabaseSessions;
  /** The API panel. */
  readonly #apis: Apis;

  constructor(options: OrenCoreOptions) {
    super();
    const log = options.log ?? ((line: string) => console.error(line));
    this.#store = options.store;
    this.#live = new LiveSessions(
      options.store,
      (method, params) => this.emit("notification", { method, params }),
      { now: options.now, fill: savedImageFill(options.store, options.agents?.env), keepIdleMs: options.threadIdleMs },
    );
    // Subthreads, goals, recovery, the turn runner and the pool need each
    // other: a turn's end tells a child's parent, moves a goal on and settles
    // what recovery recorded at its start, each of which can run a turn; an
    // agent with a turn or shell running is never stopped for being idle.
    // `busy` is only asked once the idle clock runs out, long after `turns`
    // exists, and the turn hooks only once a turn runs.
    let subthreads: Subthreads | undefined;
    this.#pool = new AgentPool(options.connect, {
      log: (agentId, line) => log(`[${agentId}] ${line}`),
      busy: (agentId) => turns.busyOn(agentId),
      ...(options.agentIdleMs !== undefined ? { idleMs: options.agentIdleMs } : {}),
    });
    const prompts = new Prompts((sessionId, event) => {
      if (isAgentPromptSession(sessionId)) this.emit("notification", { method: "agents.event", params: { sessionId, part: event } });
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
    const messageImages = new MessageImages(options.attachmentsRoot);
    const turns = new Turns({
      store: options.store,
      messageImages,
      live: this.#live,
      pool: this.#pool,
      prompts,
      sessionMeta,
      ...(skills ? { skillNames: (agentId: string, cwd: string) => skills.names(kind(agentId), cwd) } : {}),
      mcpServers: threadMcpServers(options.store, options.orenServerFor),
      onTurnStart: (sessionId, turn) => recovery.turnStarted(sessionId, turn),
      onTurnEnd: (sessionId: string, end: TurnEnd) => {
        // First, so a turn the hooks below start runs on the new build.
        void this.#pool.retireOutdated();
        recovery.turnEnded(sessionId, end);
        subthreads?.turnEnded(sessionId);
        goals.turnEnded(sessionId, end);
      },
      promptContext: (input) => promptContext(options.store, input),
      checkpoints: new TurnCheckpoints({ store: options.store, live: this.#live, log, ...(options.now ? { now: options.now } : {}) }),
      ...(options.agents ? { agentEnv: options.agents.env } : {}),
      programMissing: (agentId) => options.agents?.programs?.isMissing(agentId) ?? false,
      ...(options.now ? { now: options.now } : {}),
      ...(options.stopGraceMs === undefined ? {} : { stopGraceMs: options.stopGraceMs }),
    });
    subthreads = new Subthreads({ store: options.store, live: this.#live, turns, ...(options.now ? { now: options.now } : {}) });
    const followUp = turns.followUp.bind(turns);
    const goals = new GoalRunner({
      store: options.store,
      live: this.#live,
      start: (params) => turns.start(params),
      followUp,
      running: (sessionId) => turns.running(sessionId),
      cancel: (sessionId) => turns.cancel(sessionId),
    });
    const recovery = new TurnRecovery({
      store: options.store,
      live: this.#live,
      followUp,
      quota: (agentId) => this.#pool.lastQuota(agentId)?.pools ?? [],
      ...(options.now ? { now: options.now } : {}),
    });
    this.#recovery = recovery;
    const settingsCatalog = new SettingsCatalog({
      settings: options.store.settings,
      ...(options.appSettings ? { appSettings: options.appSettings } : {}),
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
      optionsReader: new OptionsReader({
        settings: options.store.settings,
        pool: this.#pool,
        homeCwd: options.homeCwd,
        sessionMeta,
        changed: agentsChanged,
      }),
      turns,
      goals,
      recovery,
      messageImages,
      homeCwd: options.homeCwd,
      worktreesRoot: options.worktreesRoot,
      downloadsDir: options.downloadsDir ?? join(homedir(), "Downloads"),
      settingsCatalog,
      sessionMeta,
      ...(skills ? { skills } : {}),
    };
    this.#automation = new Automation({
      store: options.store,
      live: this.#live,
      turns,
      notify,
      homeCwd: options.homeCwd,
      ...(options.clock ? { clock: options.clock } : {}),
    });
    this.on("notification", ({ method, params }) => {
      if (method === "session.status") this.#automation.sessionStatus(params as SessionStatus);
    });
    const drivers = databaseDrivers(options.sqliteWorker);
    const databases = new Databases(options.store.databases, drivers);
    this.#databaseSessions = new DatabaseSessions(options.store.databases, drivers.open);
    this.#apis = new Apis({
      store: options.store.apis,
      notify: (news) => notify("api.news", news),
      scriptWorker: options.apiScriptWorker,
      trash: options.trash,
    });
    this.#tools = orenTools({
      store: options.store,
      subthreads,
      running: (sessionId) => turns.running(sessionId),
      archive: (sessionId, archived) => setThreadArchived(deps, sessionId, archived),
      settings: settingsCatalog,
      databases,
      apis: this.#apis,
      projectOf: (sessionId) => {
        const cwd = options.store.sessions.get(sessionId)?.cwd;
        return cwd === undefined || cwd === options.homeCwd ? null : cwd;
      },
      artifactChanged: (artifact: ArtifactRow) => notify("artifact.changed", { sessionId: artifact.sessionId, artifact }),
      reportGoal: (sessionId, status, note) => goals.report(sessionId, status, note),
      ...(options.devices
        ? { devices: { service: options.devices, used: (sessionId, deviceId) => notify("device.used", { sessionId, deviceId }) } }
        : {}),
    });
    this.#handlers = {
      ...serverHandlers(deps, () => Object.keys(this.#handlers)),
      ...catalogHandlers(deps),
      ...keybindingHandlers(deps, () => notify("keybindings.changed", {})),
      ...sessionHandlers(deps),
      ...importHandlers(deps),
      ...branchHandlers(deps),
      ...threadMoveHandlers(deps),
      ...worktreeHandlers(deps),
      ...checkpointHandlers(deps),
      ...artifactHandlers(deps),
      ...mcpHandlers(deps, () => ({
        name: OREN_SERVER_NAME,
        tools: this.#tools.map(({ name, description }) => ({ name, description })),
      })),
      ...databaseHandlers(options.store.databases, databases, this.#databaseSessions),
      ...databasePanelHandlers(this.#databaseSessions),
      ...apiHandlers(this.#apis),
      ...viewHandlers(deps),
      ...turnHandlers(deps),
      ...shellHandlers(deps),
      ...exportHandlers(deps),
      ...usageHandlers(deps),
      ...terminalRunHandlers(deps),
      ...threadStateHandlers(deps),
      ...automationHandlers(this.#automation),
      ...skillHandlers(deps),
      ...(options.agents ? agentHandlers(deps, { ...options.agents, changed: agentsChanged }) : {}),
      ...(options.devices ? deviceHandlers(options.devices) : {}),
    };
  }

  /** The tools oren's MCP server offers every thread's agent. */
  get mcpTools(): readonly OrenTool[] {
    return this.#tools;
  }

  /** Errors use loop's wording: the renderer matches "Method not found" and "Unknown sessionId". */
  async call(method: string, params: unknown): Promise<unknown> {
    const handler = this.#handlers[method];
    if (!handler) throw new Error(`Method not found: ${method}`);
    return handler((params ?? {}) as Params);
  }

  /**
   * Continues what the last run cut off: turns still running when oren quit
   * for a restart or crashed, and resumes waiting on a usage limit to reset.
   * Called once, after launch.
   */
  resumeInterruptedTurns(): void {
    this.#recovery.resumeInterrupted();
  }

  /** This quit is a restart (an update, the machine shutting down): running turns go on next launch. */
  markTurnsForResume(): void {
    this.#recovery.markForResume();
  }

  /**
   * Starts scheduled tasks, picks up workflow runs a restart cut off and
   * opens the webhook listener if it is switched on. Separate from the
   * constructor so a core in a test runs nothing on a timer unless asked.
   */
  startAutomation(): Promise<void> {
    return this.#automation.start();
  }

  /** Saves what is pending, stops every agent and closes the database. */
  async stop(): Promise<void> {
    await this.#automation.stop();
    this.#recovery.stop();
    this.#live.flush();
    this.#databaseSessions.closeAll();
    this.#apis.close();
    await this.#pool.stopAll();
    this.#store.db.close();
  }
}

/**
 * Fills in the images an agent saved without reporting them (generatedImages.ts),
 * for threads stored before oren looked for the file.
 */
function savedImageFill(store: Store, env: ((agentId: string) => NodeJS.ProcessEnv) | undefined): LoadFill {
  return (row, messages) => {
    if (!row.acpAgent || !row.acpSession) return messages.slice();
    const find = imageFinderFor(kindOf(store.settings, row.acpAgent), env?.(row.acpAgent) ?? process.env, row.acpSession);
    return find ? withSavedImages(messages, find) : messages.slice();
  };
}
