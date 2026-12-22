/**
 * Sending one run of a scheduled task to its thread, and keeping its status
 * until the thread's turn ends — t3code's destinations and delivery modes:
 *
 * - **New thread each run**; **One thread, continuing the conversation**;
 *   **One thread, fresh session each run** (the same thread, a new agent
 *   session that hears nothing of the earlier runs). One-thread modes make
 *   their thread on the first run and keep it.
 * - **Queue** (the default) waits for a running turn to end; **Steer or
 *   start** hands the prompt to the running turn the way a message typed
 *   mid-turn goes. Only a continuing conversation has a turn to join.
 */
import type { RunTrigger, ScheduledTaskRow, Store } from "../store/index.js";
import type { SendParams } from "../core/turns.js";
import type { ThreadRunner, TurnOutcome } from "./threads.js";

export interface DispatchDeps {
  readonly store: Store;
  readonly runner: ThreadRunner;
  readonly now: () => number;
  readonly changed: () => void;
}

interface Pending {
  readonly runId: string;
  readonly params: SendParams;
}

/** Said of runs a restart cut off: whatever they were doing is gone with the old process. */
export const INTERRUPTED_RUN_ERROR = "oren was closed before this run finished.";

export class TaskDispatcher {
  readonly #deps: DispatchDeps;
  /** Runs whose prompt is in a thread's current turn, by thread. */
  readonly #active = new Map<string, string[]>();
  /** Queued runs waiting for the thread's turn to end, oldest first. */
  readonly #waiting = new Map<string, Pending[]>();

  constructor(deps: DispatchDeps) {
    this.#deps = deps;
  }

  /** Starts a run of `task` with `prompt`; `nextRunAt` is the task's next time after this one. */
  dispatch(task: ScheduledTaskRow, trigger: RunTrigger, prompt: string, nextRunAt: number | null): string {
    const { store, runner } = this.#deps;
    const runId = crypto.randomUUID();
    const startedAt = this.#deps.now();
    let threadId: string;
    try {
      threadId = this.#threadFor(task);
    } catch (error) {
      store.scheduledTasks.beginRun({ id: runId, taskId: task.id, trigger, threadId: task.threadId, status: "running", startedAt }, nextRunAt);
      store.scheduledTasks.setRunStatus(runId, "failed", messageOf(error));
      this.#deps.changed();
      return runId;
    }
    const params: SendParams = {
      sessionId: threadId,
      input: prompt,
      model: task.model,
      ...(task.threadMode === "fresh_session" ? { freshSession: true } : {}),
    };
    const joinsTurn = task.threadMode === "continue" && task.sendMode === "auto";
    const queue = runner.running(threadId) && !joinsTurn;
    store.scheduledTasks.beginRun({ id: runId, taskId: task.id, trigger, threadId, status: queue ? "queued" : "running", startedAt }, nextRunAt);
    if (queue) push(this.#waiting, threadId, { runId, params });
    else this.#send(runId, params);
    this.#deps.changed();
    return runId;
  }

  /** The thread a run goes to: a new one, or the task's own (made and bound on its first run). */
  #threadFor(task: ScheduledTaskRow): string {
    const { store, runner } = this.#deps;
    if (task.threadMode !== "new_thread" && task.threadId !== null) {
      if (!runner.usable(task.threadId)) throw new Error("The task's thread is archived. Unarchive it, or clear the thread to start a new one.");
      return task.threadId;
    }
    const threadId = runner.create({ cwd: task.cwd, model: task.model, title: task.title });
    if (task.threadMode !== "new_thread") store.scheduledTasks.bindThread(task.id, threadId);
    return threadId;
  }

  #send(runId: string, params: SendParams): void {
    try {
      this.#deps.runner.start(params);
      push(this.#active, params.sessionId, runId);
    } catch (error) {
      this.#deps.store.scheduledTasks.setRunStatus(runId, "failed", messageOf(error));
    }
  }

  /** Whether a run is in, or waiting for, the thread's turn. */
  watches(threadId: string): boolean {
    return this.#active.has(threadId) || this.#waiting.has(threadId);
  }

  /** A thread's turn ended: its runs take the outcome, and the next queued run goes. */
  settled(threadId: string, outcome: TurnOutcome): void {
    const finished = this.#active.get(threadId);
    const next = this.#waiting.get(threadId)?.shift();
    if (!finished && !next) return;
    this.#active.delete(threadId);
    for (const runId of finished ?? []) {
      this.#deps.store.scheduledTasks.setRunStatus(runId, outcome.ok ? "succeeded" : "failed", outcome.error ?? null);
    }
    if (next) {
      if (this.#waiting.get(threadId)?.length === 0) this.#waiting.delete(threadId);
      this.#deps.store.scheduledTasks.setRunStatus(next.runId, "running");
      this.#send(next.runId, next.params);
    }
    this.#deps.changed();
  }

  /** Runs left open by an earlier oren: nothing is carrying them now. */
  failInterruptedRuns(): void {
    for (const run of this.#deps.store.scheduledTasks.openRuns()) {
      this.#deps.store.scheduledTasks.setRunStatus(run.id, "failed", INTERRUPTED_RUN_ERROR);
    }
  }
}

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
