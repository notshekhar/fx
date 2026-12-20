/** Reading a scheduled task's save from the renderer, with t3code's rules and wording. */
import type { SendMode, ThreadMode } from "../store/index.js";
import { MIN_INTERVAL_MS, parseTimeOfDay, type Schedule, type WebhookFilter, type WebhookSignature } from "./schedule.js";

/** t3code's cap on filters per task. */
export const MAX_WEBHOOK_FILTERS = 16;

export interface TaskInput {
  readonly id?: string;
  readonly title: string;
  readonly prompt: string;
  readonly enabled: boolean;
  readonly schedule: Schedule;
  readonly cwd: string;
  readonly model: string;
  readonly threadMode: ThreadMode;
  readonly sendMode: SendMode;
  /** A new signing secret; absent keeps the saved one. */
  readonly webhookSecret?: string;
}

type Params = Record<string, unknown>;

const THREAD_MODES: readonly ThreadMode[] = ["new_thread", "continue", "fresh_session"];
const FILTER_OPS = ["equals", "notEquals", "startsWith", "in", "exists"] as const;

function requiredText(params: Params, key: string, label: string): string {
  const value = params[key];
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${label} is required.`);
  return value.trim();
}

export function parseTaskInput(params: Params): TaskInput {
  const threadMode = THREAD_MODES.find((mode) => mode === params["threadMode"]) ?? "new_thread";
  const secret = typeof params["webhookSecret"] === "string" ? params["webhookSecret"].trim() : "";
  return {
    ...(typeof params["id"] === "string" && params["id"] !== "" ? { id: params["id"] } : {}),
    title: requiredText(params, "title", "Name"),
    prompt: requiredText(params, "prompt", "Prompt"),
    enabled: params["enabled"] !== false,
    schedule: parseSchedule(params["schedule"]),
    cwd: requiredText(params, "cwd", "Project"),
    model: requiredText(params, "model", "Model"),
    threadMode,
    sendMode: params["sendMode"] === "auto" ? "auto" : "queue",
    ...(secret ? { webhookSecret: secret } : {}),
  };
}

export function parseSchedule(raw: unknown): Schedule {
  if (typeof raw !== "object" || raw === null) throw new Error("Schedule is required.");
  const input = raw as Params;
  switch (input["type"]) {
    case "interval": {
      const everyMs = input["everyMs"];
      if (typeof everyMs !== "number" || !Number.isInteger(everyMs) || everyMs < MIN_INTERVAL_MS) {
        throw new Error("Run every must be at least 1 minute.");
      }
      return { type: "interval", everyMs };
    }
    case "fixed_time":
      return parseFixedTime(input);
    case "once": {
      const runAt = input["runAt"];
      if (typeof runAt !== "number" || !Number.isFinite(runAt)) throw new Error("Pick a date and time to run at.");
      return { type: "once", runAt };
    }
    case "webhook":
      return { type: "webhook", signature: parseSignature(input["signature"]), filters: parseFilters(input["filters"]) };
    default:
      throw new Error("Schedule type must be interval, fixed_time, once or webhook.");
  }
}

function parseFixedTime(input: Params): Schedule {
  const timeOfDay = typeof input["timeOfDay"] === "string" ? input["timeOfDay"].trim() : "";
  if (!parseTimeOfDay(timeOfDay)) throw new Error("Expected a time as HH:MM, such as 09:30.");
  const weekdays = input["weekdays"];
  if (weekdays === undefined) return { type: "fixed_time", timeOfDay };
  if (!Array.isArray(weekdays) || !weekdays.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) {
    throw new Error("Weekdays are numbers from 0 (Sunday) to 6.");
  }
  if (weekdays.length === 0) throw new Error("Pick at least one day to run on.");
  return { type: "fixed_time", timeOfDay, weekdays: [...new Set(weekdays as number[])].sort() };
}

function parseSignature(raw: unknown): WebhookSignature | null {
  if (raw === null || raw === undefined) return null;
  const input = raw as Params;
  const header = typeof input["header"] === "string" ? input["header"].trim() : "";
  if (header === "") throw new Error("Header is required for a signature.");
  return {
    header,
    encoding: input["encoding"] === "base64" ? "base64" : "hex",
    prefix: typeof input["prefix"] === "string" ? input["prefix"] : "",
  };
}

function parseFilters(raw: unknown): WebhookFilter[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error("Filters must be a list.");
  if (raw.length > MAX_WEBHOOK_FILTERS) throw new Error(`At most ${MAX_WEBHOOK_FILTERS} filters.`);
  return raw.map((item: unknown, index) => parseFilter(item as Params, index));
}

function parseFilter(input: Params, index: number): WebhookFilter {
  const path = typeof input["path"] === "string" ? input["path"].trim() : "";
  if (!/^(body|headers|query)(\.|$)/.test(path)) throw new Error(`Filter ${index + 1}: the path starts with body, headers or query.`);
  const op = FILTER_OPS.find((candidate) => candidate === input["op"]);
  if (!op) throw new Error(`Filter ${index + 1}: unknown test.`);
  if (op === "exists") return { path, op };
  if (op === "in") {
    const values = Array.isArray(input["value"]) ? input["value"].filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];
    if (values.length === 0) throw new Error(`Filter ${index + 1}: list at least one value.`);
    return { path, op, value: values.map((v) => v.trim()) };
  }
  return { path, op, value: typeof input["value"] === "string" ? input["value"] : "" };
}
