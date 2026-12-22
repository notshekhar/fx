/**
 * Scheduled tasks, webhooks and workflows, as oren core keeps them
 * (`scheduledTasks.*`, `workflows.*`, apps/desktop/src/automation/). Core
 * says `automation` whenever any of them changes, and every view re-reads.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { loopCall, onLoopEvent } from "./transport";

export interface WebhookSignature {
  readonly header: string;
  readonly encoding: "hex" | "base64";
  readonly prefix: string;
}

export type WebhookFilterOp = "equals" | "notEquals" | "startsWith" | "in" | "exists";

export type WebhookFilter =
  | {
      readonly path: string;
      readonly op: "equals" | "notEquals" | "startsWith";
      readonly value: string;
    }
  | { readonly path: string; readonly op: "in"; readonly value: readonly string[] }
  | { readonly path: string; readonly op: "exists" };

export type TaskSchedule =
  | { readonly type: "interval"; readonly everyMs: number }
  | {
      readonly type: "fixed_time";
      readonly timeOfDay: string;
      readonly weekdays?: readonly number[];
    }
  | { readonly type: "once"; readonly runAt: number }
  | {
      readonly type: "webhook";
      readonly signature: WebhookSignature | null;
      readonly filters?: readonly WebhookFilter[];
    };

export type ThreadMode = "new_thread" | "continue" | "fresh_session";
export type SendMode = "queue" | "auto";
export type TaskRunStatus = "never" | "queued" | "running" | "succeeded" | "failed";

export interface ScheduledTask {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  readonly enabled: boolean;
  readonly schedule: TaskSchedule;
  readonly cwd: string;
  readonly model: string;
  readonly threadMode: ThreadMode;
  readonly threadId: string | null;
  readonly sendMode: SendMode;
  readonly nextRunAt: number | null;
  readonly lastRunAt: number | null;
  readonly lastRunStatus: TaskRunStatus;
  readonly lastRunError: string | null;
  readonly runCount: number;
  readonly webhook?: {
    readonly path: string;
    readonly url: string | null;
    readonly hasSecret: boolean;
  };
}

export interface WebhookListener {
  readonly enabled: boolean;
  readonly port: number;
  readonly running: boolean;
  readonly error: string | null;
  readonly host: string;
}

export interface ScheduledTaskList {
  readonly tasks: readonly ScheduledTask[];
  readonly timeZone: string;
  readonly webhooks: WebhookListener;
}

export interface TaskRun {
  readonly id: string;
  readonly trigger: "scheduled" | "manual" | "webhook";
  readonly threadId: string | null;
  readonly status: Exclude<TaskRunStatus, "never">;
  readonly error: string | null;
  readonly startedAt: number;
  readonly endedAt: number | null;
}

export interface WebhookDelivery {
  readonly id: string;
  readonly receivedAt: number;
  readonly method: string;
  readonly outcome: string;
  readonly signatureVerified: boolean;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly renderedPrompt: string | null;
  readonly missing: readonly string[];
  readonly error: string | null;
}

/** What `scheduledTasks.upsert` takes. */
export interface ScheduledTaskInput {
  readonly id?: string;
  readonly title: string;
  readonly prompt: string;
  readonly enabled: boolean;
  readonly schedule: TaskSchedule;
  readonly cwd: string;
  readonly model: string;
  readonly threadMode: ThreadMode;
  readonly sendMode: SendMode;
  readonly webhookSecret?: string;
}

export type WorkflowStage =
  | {
      readonly id: string;
      readonly type: "agent";
      readonly prompt: string;
      readonly model?: string;
      readonly cwd?: string;
      readonly thread?: string;
    }
  | {
      readonly id: string;
      readonly type: "approval";
      readonly title: string;
      readonly choices: readonly string[];
      readonly continueOn?: readonly string[];
    };

export interface WorkflowDefinition {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly model?: string;
  readonly cwd?: string;
  readonly stages: readonly WorkflowStage[];
}

export interface Workflow {
  readonly id: string;
  readonly name: string;
  readonly definition: WorkflowDefinition;
  readonly webhook: { readonly path: string; readonly url: string | null };
  readonly updatedAt: number;
}

export type WorkflowRunStatus =
  "running" | "waiting" | "paused" | "succeeded" | "failed" | "stopped" | "cancelled";

export interface StageState {
  readonly status: "pending" | "running" | "waiting" | "done" | "failed" | "skipped";
  readonly threadId?: string;
  readonly output?: string;
  readonly answer?: {
    readonly choice: string;
    readonly reason?: string;
    readonly answeredAt: number;
  };
  readonly error?: string;
  readonly startedAt?: number;
  readonly endedAt?: number;
}

export interface WorkflowRun {
  readonly id: string;
  readonly workflowId: string;
  readonly title: string;
  readonly definition: WorkflowDefinition;
  readonly payload: unknown;
  readonly trigger: "manual" | "webhook";
  readonly status: WorkflowRunStatus;
  readonly stageIndex: number;
  readonly stages: Readonly<Record<string, StageState>>;
  readonly error: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface WorkflowList {
  readonly workflows: readonly Workflow[];
  readonly runs: readonly WorkflowRun[];
}

/** Calls `listener` (debounced) whenever core says automation changed. */
function useAutomationChanges(listener: () => void): void {
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onLoopEvent((event) => {
      if ((event.part as { type?: unknown } | null)?.type !== "automation") return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => latest.current(), 120);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, []);
}

/** A read that follows core's changes; null while loading. */
function useAutomationRead<T>(method: string, params: Record<string, unknown> = {}) {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(params);
  const reload = useCallback(async () => {
    try {
      setValue(await loopCall<T>(method, JSON.parse(key) as Record<string, unknown>));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [method, key]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useAutomationChanges(() => void reload());
  return { value, error, reload };
}

export const useScheduledTasks = () => useAutomationRead<ScheduledTaskList>("scheduledTasks.list");
export const useTaskRuns = (id: string) =>
  useAutomationRead<readonly TaskRun[]>("scheduledTasks.runs", { id });
export const useWebhookDeliveries = (id: string) =>
  useAutomationRead<readonly WebhookDelivery[]>("scheduledTasks.deliveries", { id });
export const useWorkflows = () => useAutomationRead<WorkflowList>("workflows.list");

export const scheduledTaskActions = {
  save: (input: ScheduledTaskInput) =>
    loopCall<ScheduledTask>("scheduledTasks.upsert", { ...input }),
  setEnabled: (id: string, enabled: boolean) =>
    loopCall<ScheduledTask>("scheduledTasks.setEnabled", { id, enabled }),
  runNow: (id: string) => loopCall<ScheduledTask>("scheduledTasks.runNow", { id }),
  remove: (id: string) => loopCall("scheduledTasks.delete", { id }),
  rotateWebhookToken: (id: string) =>
    loopCall<ScheduledTask>("scheduledTasks.rotateWebhookToken", { id }),
  setWebhooks: (settings: { enabled?: boolean; port?: number }) =>
    loopCall<WebhookListener>("automation.webhooks.set", { ...settings }),
};

export const workflowActions = {
  save: (definition: string, id?: string) =>
    loopCall<Workflow>("workflows.save", { definition, ...(id ? { id } : {}) }),
  remove: (id: string) => loopCall("workflows.delete", { id }),
  start: (id: string, payload: unknown) =>
    loopCall<WorkflowRun>("workflows.start", { id, payload }),
  answer: (runId: string, choice: string, reason?: string) =>
    loopCall<WorkflowRun>("workflows.answer", { runId, choice, ...(reason ? { reason } : {}) }),
  resume: (runId: string) => loopCall<WorkflowRun>("workflows.resume", { runId }),
  cancel: (runId: string) => loopCall<WorkflowRun>("workflows.cancel", { runId }),
};

/** One entry of the model picker's list (`catalog.list`). */
export interface CatalogEntry {
  readonly id: string;
  readonly name: string;
}

export function useModelChoices(): readonly CatalogEntry[] {
  const [models, setModels] = useState<readonly CatalogEntry[]>([]);
  useEffect(() => {
    let cancelled = false;
    loopCall<readonly CatalogEntry[]>("catalog.list")
      .then((list) => {
        if (!cancelled) setModels(list.map(({ id, name }) => ({ id, name })));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return models;
}
