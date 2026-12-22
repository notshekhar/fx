/**
 * oren's automation (docs/oren/automation.md): scheduled tasks, their webhooks
 * and workflows, wired to oren core's threads and to the webhook listener.
 */
import type { Store } from "../store/index.js";
import type { LiveSessions } from "../core/live.js";
import { ScheduledTaskService, TASK_HOOK_PREFIX, newHookToken } from "./scheduledTasks.js";
import { systemClock, type Clock } from "./scheduler.js";
import { threadRunner, watchTurns, type SessionStatus, type TurnStarter } from "./threads.js";
import { WEBHOOK_HOST, WebhookServer, type WebhookServerStatus } from "./webhookServer.js";
import { NOT_FOUND, type IncomingWebhook, type WebhookAnswer } from "./webhookTrigger.js";
import { WorkflowEngine } from "./workflows/engine.js";
import { WORKFLOW_HOOK_PREFIX, WorkflowService } from "./workflows/service.js";

export interface AutomationDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly turns: TurnStarter;
  readonly notify: (method: string, params: unknown) => void;
  readonly homeCwd: string;
  readonly clock?: Clock;
}

export interface WebhookSettings {
  readonly enabled: boolean;
  readonly port: number;
}

export const WEBHOOK_SETTINGS_KEY = "automation.webhooks";
/** Off until switched on; the port is an explicit high one, never a common default. */
export const DEFAULT_WEBHOOK_SETTINGS: WebhookSettings = { enabled: false, port: 47731 };

export type WebhookListener = WebhookSettings & Pick<WebhookServerStatus, "running" | "error"> & { readonly host: string };

export class Automation {
  readonly tasks: ScheduledTaskService;
  readonly workflows: WorkflowService;
  readonly #engine: WorkflowEngine;
  readonly #deps: AutomationDeps;
  readonly #server: WebhookServer;
  readonly #onStatus: (status: SessionStatus) => void;
  /** Once stopped, a turn that settles late is ignored: the database is closing. */
  #stopped = false;

  constructor(deps: AutomationDeps) {
    this.#deps = deps;
    const clock = deps.clock ?? systemClock;
    const runner = threadRunner(deps.store, deps.live, deps.turns);
    const changed = () => deps.notify("automation.changed", {});
    const webhookUrl = (path: string) => {
      const { running, port } = this.#server.status;
      return running && port !== null ? `http://${WEBHOOK_HOST}:${port}${path}` : null;
    };
    this.#server = new WebhookServer((request) => this.#route(request));
    this.tasks = new ScheduledTaskService({ store: deps.store, clock, runner, changed, webhookUrl });
    this.#engine = new WorkflowEngine({ store: deps.store, runner, now: () => clock.now(), changed, homeCwd: deps.homeCwd });
    this.workflows = new WorkflowService({ store: deps.store, engine: this.#engine, changed, webhookUrl, newToken: newHookToken });
    const watching = (threadId: string) => !this.#stopped && (this.tasks.watches(threadId) || this.#engine.watches(threadId));
    const settle = watchTurns(runner, watching, (threadId, outcome) => {
      this.tasks.settled(threadId, outcome);
      this.#engine.settled(threadId, outcome);
    });
    this.#onStatus = (status) => {
      if (this.#stopped) return;
      if (status.change === "deleted") this.tasks.threadDeleted(status.sessionId);
      settle(status);
    };
  }

  get engine(): WorkflowEngine {
    return this.#engine;
  }

  /** Every `session.status` core sends: how runs hear their turns end. */
  sessionStatus(status: SessionStatus): void {
    this.#onStatus(status);
  }

  /** Starts the timer, picks up interrupted runs, and opens the listener when it is switched on. */
  async start(): Promise<void> {
    this.tasks.start();
    this.#engine.recover();
    await this.#applyWebhookSettings();
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    this.tasks.stop();
    await this.#server.close();
  }

  webhookListener(): WebhookListener {
    const { running, error } = this.#server.status;
    return { ...this.#webhookSettings(), running, error, host: WEBHOOK_HOST };
  }

  async setWebhookSettings(input: Partial<WebhookSettings>): Promise<WebhookListener> {
    const current = this.#webhookSettings();
    const port = input.port ?? current.port;
    if (!Number.isInteger(port) || port < 1024 || port > 65_535) throw new Error("Port must be a number from 1024 to 65535.");
    this.#deps.store.settings.set(WEBHOOK_SETTINGS_KEY, { enabled: input.enabled ?? current.enabled, port });
    await this.#applyWebhookSettings();
    this.#deps.notify("automation.changed", {});
    return this.webhookListener();
  }

  #webhookSettings(): WebhookSettings {
    return { ...DEFAULT_WEBHOOK_SETTINGS, ...this.#deps.store.settings.get<Partial<WebhookSettings>>(WEBHOOK_SETTINGS_KEY) };
  }

  async #applyWebhookSettings(): Promise<void> {
    const settings = this.#webhookSettings();
    if (settings.enabled) await this.#server.listen(settings.port);
    else await this.#server.close();
  }

  /** `/hooks/tasks/<id>/<token>` or `/hooks/workflows/<id>/<token>`. */
  #route(request: IncomingWebhook): WebhookAnswer {
    const match = /^(\/hooks\/(?:tasks|workflows))\/([^/]+)\/([^/]+)\/?$/.exec(request.path);
    if (!match) return NOT_FOUND;
    const [, prefix, id, token] = match;
    const decodedId = safeDecode(id!);
    if (decodedId === null) return NOT_FOUND;
    if (prefix === TASK_HOOK_PREFIX) return this.tasks.triggerWebhook(decodedId, token!, request);
    if (prefix === WORKFLOW_HOOK_PREFIX) return this.workflows.deliver(decodedId, token!, request);
    return NOT_FOUND;
  }
}

function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}
