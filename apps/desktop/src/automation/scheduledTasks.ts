/**
 * Scheduled tasks, as Settings → Scheduled tasks sees them: save, switch on
 * and off, run now, delete, read their runs and webhook requests. The timer
 * is scheduler.ts, the sending taskDispatch.ts, webhooks webhookTrigger.ts.
 */
import { randomBytes } from "node:crypto";

import type { ScheduledTaskRow, Store, TaskFields } from "../store/index.js";
import { isSameSchedule, nextRunAt, type Schedule } from "./schedule.js";
import { Scheduler, type Clock } from "./scheduler.js";
import { parseTaskInput, type TaskInput } from "./taskInput.js";
import { TaskDispatcher } from "./taskDispatch.js";
import type { ThreadRunner, TurnOutcome } from "./threads.js";
import { triggerTaskWebhook, type IncomingWebhook, type WebhookAnswer } from "./webhookTrigger.js";

/** Where a task's webhook is served, under the listener's address. */
export const TASK_HOOK_PREFIX = "/hooks/tasks";

/** A task as the renderer gets it: its secrets never leave core. */
export type TaskView = Omit<ScheduledTaskRow, "webhookToken" | "webhookSecret"> & {
  readonly webhook?: { readonly path: string; readonly url: string | null; readonly hasSecret: boolean };
};

export interface ScheduledTaskDeps {
  readonly store: Store;
  readonly clock: Clock;
  readonly runner: ThreadRunner;
  readonly changed: () => void;
  /** The full URL for a webhook path, or null while the listener is off. */
  readonly webhookUrl: (path: string) => string | null;
}

/** A URL token: long and random enough that it can't be guessed. */
export function newHookToken(): string {
  return randomBytes(24).toString("base64url");
}

export class ScheduledTaskService {
  readonly #deps: ScheduledTaskDeps;
  readonly #dispatcher: TaskDispatcher;
  readonly #scheduler: Scheduler;

  constructor(deps: ScheduledTaskDeps) {
    this.#deps = deps;
    const now = () => deps.clock.now();
    this.#dispatcher = new TaskDispatcher({ store: deps.store, runner: deps.runner, now, changed: deps.changed });
    this.#scheduler = new Scheduler({
      store: deps.store,
      clock: deps.clock,
      changed: deps.changed,
      run: (task, next) => this.#dispatcher.dispatch(task, "scheduled", task.prompt, next),
    });
  }

  /** Closes runs an earlier oren left open, then runs (or skips) what came due while it was closed. */
  start(): void {
    this.#dispatcher.failInterruptedRuns();
    this.#scheduler.start();
  }

  stop(): void {
    this.#scheduler.stop();
  }

  /** Runs what is due now; the timer calls it, and tests do. */
  tick(): void {
    this.#scheduler.tick();
  }

  list(): TaskView[] {
    return this.#tasks.list().map((task) => this.#view(task));
  }

  upsert(params: Record<string, unknown>): TaskView {
    const input = parseTaskInput(params);
    const existing = input.id === undefined ? null : this.#tasks.get(input.id);
    if (input.id !== undefined && !existing) throw new Error("This scheduled task no longer exists.");
    const fields = this.#fields(input, existing, params["unbindThread"] === true);
    const saved = existing ? this.#tasks.update(existing.id, fields) : this.#tasks.create(crypto.randomUUID(), fields);
    this.#saved();
    return this.#view(saved);
  }

  #fields(input: TaskInput, existing: ScheduledTaskRow | null, unbind: boolean): TaskFields {
    const webhook = input.schedule.type === "webhook";
    const signed = webhook && input.schedule.signature !== null;
    const secret = signed ? (input.webhookSecret ?? existing?.webhookSecret ?? null) : null;
    if (signed && !secret) throw new Error("Enter the secret the sender signs requests with.");
    const keepThread = input.threadMode !== "new_thread" && !unbind && existing?.cwd === input.cwd;
    return {
      title: input.title,
      prompt: input.prompt,
      enabled: input.enabled,
      schedule: input.schedule,
      cwd: input.cwd,
      model: input.model,
      threadMode: input.threadMode,
      threadId: keepThread ? existing.threadId : null,
      sendMode: input.sendMode,
      webhookToken: webhook ? (existing?.webhookToken ?? newHookToken()) : null,
      webhookSecret: secret,
      nextRunAt: this.#nextAfterSave(input, existing),
    };
  }

  /** An edit that keeps the same times keeps the pending run; anything else counts from now. */
  #nextAfterSave(input: Pick<TaskInput, "enabled" | "schedule">, existing: ScheduledTaskRow | null): number | null {
    if (!input.enabled) return null;
    if (existing?.enabled && existing.nextRunAt !== null && isSameSchedule(existing.schedule, input.schedule)) return existing.nextRunAt;
    return this.#firstRun(input.schedule);
  }

  #firstRun(schedule: Schedule): number | null {
    const next = nextRunAt(schedule, this.#deps.clock.now());
    if (schedule.type === "once" && next === null) throw new Error("The run time has passed. Pick a time in the future.");
    return next;
  }

  setEnabled(id: string, enabled: boolean): TaskView {
    const task = this.#require(id);
    const saved = this.#tasks.update(id, { ...task, enabled, nextRunAt: this.#nextAfterSave({ enabled, schedule: task.schedule }, task) });
    this.#saved();
    return this.#view(saved);
  }

  delete(id: string): void {
    this.#tasks.delete(id);
    this.#saved();
  }

  runNow(id: string): TaskView {
    const task = this.#require(id);
    if (task.schedule.type === "webhook") throw new Error("A webhook task runs when its URL is called.");
    // A manual run doesn't use up the scheduled one.
    this.#dispatcher.dispatch(task, "manual", task.prompt, task.nextRunAt);
    return this.#view(this.#require(id));
  }

  rotateWebhookToken(id: string): TaskView {
    const task = this.#require(id);
    if (task.schedule.type !== "webhook") throw new Error("Only a webhook task has a URL.");
    const saved = this.#tasks.update(id, { ...task, webhookToken: newHookToken() });
    this.#deps.changed();
    return this.#view(saved);
  }

  runs(id: string) {
    return this.#tasks.runs(id);
  }

  deliveries(id: string) {
    return this.#tasks.deliveries(id);
  }

  triggerWebhook(taskId: string, token: string, request: IncomingWebhook): WebhookAnswer {
    return triggerTaskWebhook(
      { store: this.#deps.store, dispatcher: this.#dispatcher, now: () => this.#deps.clock.now(), changed: this.#deps.changed },
      taskId,
      token,
      request,
    );
  }

  watches(threadId: string): boolean {
    return this.#dispatcher.watches(threadId);
  }

  settled(threadId: string, outcome: TurnOutcome): void {
    this.#dispatcher.settled(threadId, outcome);
  }

  /** Deleting a task's thread deletes the task, as in t3code. */
  threadDeleted(threadId: string): void {
    const bound = this.#tasks.boundTo(threadId);
    for (const task of bound) this.#tasks.delete(task.id);
    if (bound.length > 0) this.#saved();
  }

  get #tasks() {
    return this.#deps.store.scheduledTasks;
  }

  #require(id: string): ScheduledTaskRow {
    const task = this.#tasks.get(id);
    if (!task) throw new Error("This scheduled task no longer exists.");
    return task;
  }

  #saved(): void {
    this.#scheduler.rearm();
    this.#deps.changed();
  }

  #view(task: ScheduledTaskRow): TaskView {
    const { webhookToken, webhookSecret, ...rest } = task;
    if (!webhookToken) return rest;
    const path = `${TASK_HOOK_PREFIX}/${encodeURIComponent(task.id)}/${webhookToken}`;
    return { ...rest, webhook: { path, url: this.#deps.webhookUrl(path), hasSecret: webhookSecret !== null } };
  }
}
