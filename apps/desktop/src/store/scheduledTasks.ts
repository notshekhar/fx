/**
 * Scheduled tasks (Settings → Scheduled tasks), each run they made and the
 * webhook requests they got. The scheduler is automation/scheduledTasks.ts;
 * this is only the rows.
 */
import type { DatabaseSync } from "node:sqlite";

import type { Schedule } from "../automation/schedule.js";

/** Where runs go — t3code's three destinations. One-thread modes bind their thread on the first run. */
export type ThreadMode = "new_thread" | "continue" | "fresh_session";
/** `queue` waits for the thread's turn to end; `auto` steers into it when the agent can take it. */
export type SendMode = "queue" | "auto";
export type RunStatus = "never" | "queued" | "running" | "succeeded" | "failed";
export type RunTrigger = "scheduled" | "manual" | "webhook";

export interface ScheduledTaskRow {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  readonly enabled: boolean;
  readonly schedule: Schedule;
  readonly cwd: string;
  /** `<agent>/<model>`. */
  readonly model: string;
  readonly threadMode: ThreadMode;
  readonly threadId: string | null;
  readonly sendMode: SendMode;
  readonly webhookToken: string | null;
  readonly webhookSecret: string | null;
  readonly nextRunAt: number | null;
  readonly lastRunAt: number | null;
  readonly lastRunStatus: RunStatus;
  readonly lastRunError: string | null;
  readonly runCount: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** What a save sets; the run bookkeeping is kept apart. */
export type TaskFields = Pick<
  ScheduledTaskRow,
  | "title"
  | "prompt"
  | "enabled"
  | "schedule"
  | "cwd"
  | "model"
  | "threadMode"
  | "threadId"
  | "sendMode"
  | "webhookToken"
  | "webhookSecret"
  | "nextRunAt"
>;

export interface TaskRunRow {
  readonly id: string;
  readonly taskId: string;
  readonly trigger: RunTrigger;
  readonly threadId: string | null;
  readonly status: Exclude<RunStatus, "never">;
  readonly error: string | null;
  readonly startedAt: number;
  readonly endedAt: number | null;
}

export type DeliveryOutcome = "accepted" | "rejected_signature" | "disabled" | "rate_limited" | "filtered" | "dispatch_failed";

export interface DeliveryRow {
  readonly id: string;
  readonly taskId: string;
  readonly receivedAt: number;
  readonly method: string;
  readonly outcome: DeliveryOutcome;
  readonly signatureVerified: boolean;
  readonly headers: Record<string, string>;
  readonly body: string;
  readonly renderedPrompt: string | null;
  readonly missing: readonly string[];
  readonly error: string | null;
}

/** t3code keeps the last 50 requests per task. */
const DELIVERIES_KEPT = 50;
/** Enough history to see a pattern of failures without growing forever. */
const RUNS_KEPT = 100;

type Raw = Record<string, string | number | null>;

function taskOf(row: Raw): ScheduledTaskRow {
  return {
    id: row["id"] as string,
    title: row["title"] as string,
    prompt: row["prompt"] as string,
    enabled: row["enabled"] === 1,
    schedule: JSON.parse(row["schedule"] as string) as Schedule,
    cwd: row["cwd"] as string,
    model: row["model"] as string,
    threadMode: row["thread_mode"] as ThreadMode,
    threadId: row["thread_id"] as string | null,
    sendMode: row["send_mode"] as SendMode,
    webhookToken: row["webhook_token"] as string | null,
    webhookSecret: row["webhook_secret"] as string | null,
    nextRunAt: row["next_run_at"] as number | null,
    lastRunAt: row["last_run_at"] as number | null,
    lastRunStatus: row["last_run_status"] as RunStatus,
    lastRunError: row["last_run_error"] as string | null,
    runCount: row["run_count"] as number,
    createdAt: row["created_at"] as number,
    updatedAt: row["updated_at"] as number,
  };
}

function runOf(row: Raw): TaskRunRow {
  return {
    id: row["id"] as string,
    taskId: row["task_id"] as string,
    trigger: row["trigger"] as RunTrigger,
    threadId: row["thread_id"] as string | null,
    status: row["status"] as TaskRunRow["status"],
    error: row["error"] as string | null,
    startedAt: row["started_at"] as number,
    endedAt: row["ended_at"] as number | null,
  };
}

function deliveryOf(row: Raw): DeliveryRow {
  return {
    id: row["id"] as string,
    taskId: row["task_id"] as string,
    receivedAt: row["received_at"] as number,
    method: row["method"] as string,
    outcome: row["outcome"] as DeliveryOutcome,
    signatureVerified: row["signature_verified"] === 1,
    headers: JSON.parse(row["headers"] as string) as Record<string, string>,
    body: row["body"] as string,
    renderedPrompt: row["rendered_prompt"] as string | null,
    missing: JSON.parse(row["missing"] as string) as string[],
    error: row["error"] as string | null,
  };
}

export class ScheduledTasks {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  list(): ScheduledTaskRow[] {
    return (this.#db.prepare("SELECT * FROM scheduled_tasks ORDER BY created_at").all() as Raw[]).map(taskOf);
  }

  get(id: string): ScheduledTaskRow | null {
    const row = this.#db.prepare("SELECT * FROM scheduled_tasks WHERE id = ?").get(id) as Raw | undefined;
    return row ? taskOf(row) : null;
  }

  /** Enabled tasks due at `now`, not already running. */
  due(now: number): ScheduledTaskRow[] {
    const rows = this.#db
      .prepare(
        "SELECT * FROM scheduled_tasks WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? AND last_run_status NOT IN ('running', 'queued') ORDER BY next_run_at",
      )
      .all(now) as Raw[];
    return rows.map(taskOf);
  }

  /** The soonest time any enabled task is due. */
  nextDue(): number | null {
    const row = this.#db.prepare("SELECT MIN(next_run_at) AS at FROM scheduled_tasks WHERE enabled = 1").get() as { at: number | null };
    return row.at;
  }

  create(id: string, fields: TaskFields): ScheduledTaskRow {
    const now = this.#now();
    this.#db
      .prepare(
        `INSERT INTO scheduled_tasks (id, title, prompt, enabled, schedule, cwd, model, thread_mode, thread_id, send_mode,
           webhook_token, webhook_secret, next_run_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, ...this.#fieldValues(fields), now, now);
    return this.get(id)!;
  }

  update(id: string, fields: TaskFields): ScheduledTaskRow {
    this.#db
      .prepare(
        `UPDATE scheduled_tasks SET title = ?, prompt = ?, enabled = ?, schedule = ?, cwd = ?, model = ?, thread_mode = ?,
           thread_id = ?, send_mode = ?, webhook_token = ?, webhook_secret = ?, next_run_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(...this.#fieldValues(fields), this.#now(), id);
    return this.get(id)!;
  }

  #fieldValues(fields: TaskFields) {
    return [
      fields.title,
      fields.prompt,
      fields.enabled ? 1 : 0,
      JSON.stringify(fields.schedule),
      fields.cwd,
      fields.model,
      fields.threadMode,
      fields.threadId,
      fields.sendMode,
      fields.webhookToken,
      fields.webhookSecret,
      fields.nextRunAt,
    ] as const;
  }

  setNextRun(id: string, nextRunAt: number | null, missedError?: string): void {
    if (missedError === undefined) {
      this.#db.prepare("UPDATE scheduled_tasks SET next_run_at = ?, updated_at = ? WHERE id = ?").run(nextRunAt, this.#now(), id);
      return;
    }
    this.#db
      .prepare("UPDATE scheduled_tasks SET next_run_at = ?, last_run_status = 'failed', last_run_error = ?, updated_at = ? WHERE id = ?")
      .run(nextRunAt, missedError, this.#now(), id);
  }

  bindThread(id: string, threadId: string | null): void {
    this.#db.prepare("UPDATE scheduled_tasks SET thread_id = ? WHERE id = ?").run(threadId, id);
  }

  delete(id: string): void {
    this.#db.prepare("DELETE FROM scheduled_tasks WHERE id = ?").run(id);
  }

  /** Tasks whose destination is this thread: deleting the thread deletes them, as in t3code. */
  boundTo(threadId: string): ScheduledTaskRow[] {
    return (this.#db.prepare("SELECT * FROM scheduled_tasks WHERE thread_id = ? AND thread_mode <> 'new_thread'").all(threadId) as Raw[]).map(taskOf);
  }

  /** A run begins: the task shows it, counts it and moves on to its next time. */
  beginRun(run: Omit<TaskRunRow, "endedAt" | "error">, nextRunAt: number | null): void {
    this.#db
      .prepare("INSERT INTO scheduled_task_runs (id, task_id, trigger, thread_id, status, started_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(run.id, run.taskId, run.trigger, run.threadId, run.status, run.startedAt);
    this.#db
      .prepare(
        `UPDATE scheduled_tasks SET last_run_at = ?, last_run_status = ?, last_run_error = NULL, run_count = run_count + 1,
           next_run_at = ?, updated_at = ? WHERE id = ?`,
      )
      .run(run.startedAt, run.status, nextRunAt, this.#now(), run.taskId);
    this.#db
      .prepare(
        `DELETE FROM scheduled_task_runs WHERE task_id = ? AND id NOT IN
           (SELECT id FROM scheduled_task_runs WHERE task_id = ? ORDER BY started_at DESC LIMIT ${RUNS_KEPT})`,
      )
      .run(run.taskId, run.taskId);
  }

  /** A queued run's turn started, or a run ended: the run and its task say so. */
  setRunStatus(runId: string, status: TaskRunRow["status"], error: string | null = null): void {
    const ended = status === "succeeded" || status === "failed" ? this.#now() : null;
    this.#db.prepare("UPDATE scheduled_task_runs SET status = ?, error = ?, ended_at = ? WHERE id = ?").run(status, error, ended, runId);
    const run = this.#db.prepare("SELECT task_id FROM scheduled_task_runs WHERE id = ?").get(runId) as { task_id: string } | undefined;
    if (!run) return;
    // Only the task's latest run speaks for it.
    this.#db
      .prepare(
        `UPDATE scheduled_tasks SET last_run_status = ?, last_run_error = ?, updated_at = ?
         WHERE id = ? AND ? = (SELECT id FROM scheduled_task_runs WHERE task_id = ? ORDER BY started_at DESC, rowid DESC LIMIT 1)`,
      )
      .run(status, error, this.#now(), run.task_id, runId, run.task_id);
  }

  runs(taskId: string, limit = 20): TaskRunRow[] {
    return (
      this.#db.prepare("SELECT * FROM scheduled_task_runs WHERE task_id = ? ORDER BY started_at DESC, rowid DESC LIMIT ?").all(taskId, limit) as Raw[]
    ).map(runOf);
  }

  /** Runs not yet ended: after a restart, none of them can still be going. */
  openRuns(): TaskRunRow[] {
    return (this.#db.prepare("SELECT * FROM scheduled_task_runs WHERE status IN ('queued', 'running')").all() as Raw[]).map(runOf);
  }

  addDelivery(delivery: DeliveryRow): void {
    this.#db
      .prepare(
        `INSERT INTO webhook_deliveries (id, task_id, received_at, method, outcome, signature_verified, headers, body, rendered_prompt, missing, error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        delivery.id,
        delivery.taskId,
        delivery.receivedAt,
        delivery.method,
        delivery.outcome,
        delivery.signatureVerified ? 1 : 0,
        JSON.stringify(delivery.headers),
        delivery.body,
        delivery.renderedPrompt,
        JSON.stringify(delivery.missing),
        delivery.error,
      );
    this.#db
      .prepare(
        `DELETE FROM webhook_deliveries WHERE task_id = ? AND id NOT IN
           (SELECT id FROM webhook_deliveries WHERE task_id = ? ORDER BY received_at DESC LIMIT ${DELIVERIES_KEPT})`,
      )
      .run(delivery.taskId, delivery.taskId);
  }

  deliveries(taskId: string): DeliveryRow[] {
    return (this.#db.prepare("SELECT * FROM webhook_deliveries WHERE task_id = ? ORDER BY received_at DESC, rowid DESC").all(taskId) as Raw[]).map(
      deliveryOf,
    );
  }

  /** Accepted requests in the last minute, for the rate limit. */
  acceptedSince(taskId: string, since: number): number {
    const row = this.#db
      .prepare("SELECT COUNT(*) AS n FROM webhook_deliveries WHERE task_id = ? AND outcome = 'accepted' AND received_at >= ?")
      .get(taskId, since) as { n: number };
    return row.n;
  }
}
