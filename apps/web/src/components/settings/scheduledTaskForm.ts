/**
 * Settings → Scheduled tasks: the task form's state, turning it into a save
 * and back, and the words a task is described with — t3code's wording.
 */
import type {
  ScheduledTask,
  ScheduledTaskInput,
  SendMode,
  TaskRunStatus,
  TaskSchedule,
  ThreadMode,
  WebhookFilter,
  WebhookFilterOp,
} from "../../loop/automation";

export type ScheduleMode = "fixed" | "interval" | "once" | "webhook";

export interface FilterDraft {
  readonly key: string;
  readonly path: string;
  readonly op: WebhookFilterOp;
  readonly value: string;
}

export interface TaskDraft {
  readonly title: string;
  readonly prompt: string;
  readonly enabled: boolean;
  readonly cwd: string;
  readonly model: string;
  readonly threadMode: ThreadMode;
  readonly sendMode: SendMode;
  readonly scheduleMode: ScheduleMode;
  readonly timeOfDay: string;
  /** 0 = Sunday. */
  readonly weekdays: readonly number[];
  readonly intervalMinutes: string;
  /** A `datetime-local` value, such as 2026-12-21T15:00. */
  readonly runAt: string;
  readonly requireSignature: boolean;
  readonly signatureHeader: string;
  readonly signaturePrefix: string;
  readonly signatureEncoding: "hex" | "base64";
  /** Blank keeps the saved secret. */
  readonly secret: string;
  readonly filters: readonly FilterDraft[];
}

export const EVERY_DAY: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MINUTE = 60_000;

export const THREAD_MODE_LABELS: Record<ThreadMode, string> = {
  new_thread: "New thread each run",
  continue: "One thread, continuing the conversation",
  fresh_session: "One thread, fresh session each run",
};

export const SEND_MODE_LABELS: Record<SendMode, { label: string; description: string }> = {
  queue: { label: "Queue", description: "Waits for the current turn to finish." },
  auto: {
    label: "Steer or start",
    description: "Sends the prompt into a running turn when the agent can take it.",
  },
};

export const SCHEDULE_MODE_OPTIONS: ReadonlyArray<{ value: ScheduleMode; label: string }> = [
  { value: "fixed", label: "At a time" },
  { value: "interval", label: "Every interval" },
  { value: "once", label: "Once" },
  { value: "webhook", label: "On webhook" },
];

export const FILTER_OP_LABELS: Record<WebhookFilterOp, string> = {
  equals: "equals",
  notEquals: "does not equal",
  startsWith: "starts with",
  in: "is one of",
  exists: "exists",
};

export const RUN_STATUS_LABELS: Record<Exclude<TaskRunStatus, "never">, string> = {
  queued: "Queued",
  running: "Running",
  succeeded: "Succeeded",
  failed: "Failed",
};

export const dayName = (day: number) => DAY_NAMES[day] ?? String(day);

/** t3code's examples on an empty page. */
export const TASK_TEMPLATES: ReadonlyArray<{
  title: string;
  description: string;
  prompt: string;
  patch: Partial<TaskDraft>;
}> = [
  {
    title: "Nightly dependency check",
    description: "Daily at 02:00",
    prompt: "Update outdated dependencies and open a PR if tests pass.",
    patch: { scheduleMode: "fixed", timeOfDay: "02:00", weekdays: EVERY_DAY },
  },
  {
    title: "Triage new issues",
    description: "Weekdays at 09:30",
    prompt: "Label and summarize issues opened since yesterday.",
    patch: { scheduleMode: "fixed", timeOfDay: "09:30", weekdays: WEEKDAYS },
  },
  {
    title: "Watch flaky tests",
    description: "Every 6 hours",
    prompt: "Rerun the flaky suite and report tests that failed twice.",
    patch: { scheduleMode: "interval", intervalMinutes: "360" },
  },
];

let filterKey = 0;
export const newFilter = (): FilterDraft => ({
  key: `filter-${++filterKey}`,
  path: "",
  op: "equals",
  value: "",
});

const pad = (value: number) => String(value).padStart(2, "0");

export function toLocalInput(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function emptyDraft(defaults: { cwd: string; model: string; now: number }): TaskDraft {
  return {
    title: "",
    prompt: "",
    enabled: true,
    cwd: defaults.cwd,
    model: defaults.model,
    threadMode: "new_thread",
    sendMode: "queue",
    scheduleMode: "fixed",
    timeOfDay: "09:00",
    weekdays: EVERY_DAY,
    intervalMinutes: "60",
    runAt: toLocalInput(defaults.now + 60 * MINUTE),
    requireSignature: false,
    signatureHeader: "x-hub-signature-256",
    signaturePrefix: "sha256=",
    signatureEncoding: "hex",
    secret: "",
    filters: [],
  };
}

export function draftFromTask(task: ScheduledTask, now: number): TaskDraft {
  const base = {
    ...emptyDraft({ cwd: task.cwd, model: task.model, now }),
    title: task.title,
    prompt: task.prompt,
    enabled: task.enabled,
    threadMode: task.threadMode,
    sendMode: task.sendMode,
  };
  const { schedule } = task;
  switch (schedule.type) {
    case "fixed_time":
      return {
        ...base,
        scheduleMode: "fixed",
        timeOfDay: schedule.timeOfDay,
        weekdays: schedule.weekdays?.length ? schedule.weekdays : EVERY_DAY,
      };
    case "interval":
      return {
        ...base,
        scheduleMode: "interval",
        intervalMinutes: String(Math.round(schedule.everyMs / MINUTE)),
      };
    case "once":
      return { ...base, scheduleMode: "once", runAt: toLocalInput(schedule.runAt) };
    case "webhook":
      return {
        ...base,
        scheduleMode: "webhook",
        requireSignature: schedule.signature !== null,
        ...(schedule.signature
          ? {
              signatureHeader: schedule.signature.header,
              signaturePrefix: schedule.signature.prefix,
              signatureEncoding: schedule.signature.encoding,
            }
          : {}),
        filters: (schedule.filters ?? []).map((filter) => ({
          ...newFilter(),
          path: filter.path,
          op: filter.op,
          value:
            filter.op === "exists"
              ? ""
              : filter.op === "in"
                ? filter.value.join(", ")
                : filter.value,
        })),
      };
  }
}

/** The save for `draft`, or what to fix first. */
export function inputFromDraft(
  draft: TaskDraft,
  editing: ScheduledTask | null,
): { input: ScheduledTaskInput } | { error: string } {
  if (!draft.title.trim()) return { error: "Name is required." };
  if (!draft.cwd.trim()) return { error: "Select a project." };
  if (!draft.prompt.trim()) return { error: "Prompt is required." };
  const schedule = scheduleFromDraft(draft);
  if ("error" in schedule) return schedule;
  const signed = schedule.schedule.type === "webhook" && schedule.schedule.signature !== null;
  if (signed && !draft.secret.trim() && !editing?.webhook?.hasSecret)
    return { error: "Enter the secret the sender signs requests with." };
  return {
    input: {
      ...(editing ? { id: editing.id } : {}),
      title: draft.title.trim(),
      prompt: draft.prompt.trim(),
      enabled: draft.enabled,
      schedule: schedule.schedule,
      cwd: draft.cwd.trim(),
      model: draft.model,
      threadMode: draft.threadMode,
      sendMode: draft.sendMode,
      ...(signed && draft.secret.trim() ? { webhookSecret: draft.secret.trim() } : {}),
    },
  };
}

function scheduleFromDraft(draft: TaskDraft): { schedule: TaskSchedule } | { error: string } {
  switch (draft.scheduleMode) {
    case "fixed": {
      if (!/^([01]?\d|2[0-3]):([0-5]\d)$/.test(draft.timeOfDay.trim()))
        return { error: "Expected a time as HH:MM, such as 09:30." };
      if (draft.weekdays.length === 0) return { error: "Pick at least one day to run on." };
      const weekdays = draft.weekdays.length === 7 ? {} : { weekdays: [...draft.weekdays].sort() };
      return { schedule: { type: "fixed_time", timeOfDay: draft.timeOfDay.trim(), ...weekdays } };
    }
    case "interval": {
      const minutes = Number(draft.intervalMinutes);
      if (!Number.isInteger(minutes) || minutes < 1)
        return { error: "Run every must be a whole number of minutes, at least 1." };
      return { schedule: { type: "interval", everyMs: minutes * MINUTE } };
    }
    case "once": {
      const runAt = new Date(draft.runAt).getTime();
      if (!Number.isFinite(runAt)) return { error: "Pick a date and time to run at." };
      return { schedule: { type: "once", runAt } };
    }
    case "webhook":
      return webhookScheduleFromDraft(draft);
  }
}

function webhookScheduleFromDraft(
  draft: TaskDraft,
): { schedule: TaskSchedule } | { error: string } {
  const filters: WebhookFilter[] = [];
  for (const [index, filter] of draft.filters.entries()) {
    const path = filter.path.trim();
    if (!/^(body|headers|query)(\.|$)/.test(path))
      return { error: `Filter ${index + 1}: the path starts with body, headers or query.` };
    if (filter.op === "exists") filters.push({ path, op: "exists" });
    else if (filter.op === "in") {
      const values = filter.value
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
      if (values.length === 0) return { error: `Filter ${index + 1}: list at least one value.` };
      filters.push({ path, op: "in", value: values });
    } else filters.push({ path, op: filter.op, value: filter.value });
  }
  if (draft.requireSignature && !draft.signatureHeader.trim())
    return { error: "Header is required for a signature." };
  const signature = draft.requireSignature
    ? {
        header: draft.signatureHeader.trim(),
        prefix: draft.signaturePrefix,
        encoding: draft.signatureEncoding,
      }
    : null;
  return { schedule: { type: "webhook", signature, filters } };
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatTimeOfDay(timeOfDay: string): string {
  const [hour, minute] = timeOfDay.split(":").map(Number);
  return timeFormat.format(new Date(2000, 0, 1, hour ?? 0, minute ?? 0));
}

/** "Daily at 9:30 AM", "Weekdays at …", "Mon, Wed at …", "Every 60 min", "Once, …", "On webhook". */
export function scheduleLabel(schedule: TaskSchedule): string {
  switch (schedule.type) {
    case "webhook":
      return "On webhook";
    case "once":
      return `Once, ${dateTimeFormat.format(schedule.runAt)}`;
    case "interval":
      return `Every ${Math.round(schedule.everyMs / MINUTE)} min`;
    case "fixed_time": {
      const time = formatTimeOfDay(schedule.timeOfDay);
      const days = [...new Set(schedule.weekdays ?? [])].sort();
      if (days.length === 0 || days.length === 7) return `Daily at ${time}`;
      if (days.length === 5 && days.every((day) => day >= 1 && day <= 5))
        return `Weekdays at ${time}`;
      return `${days.map(dayName).join(", ")} at ${time}`;
    }
  }
}

/** "in 5 min", "in 3 h", "in 2 d", or "now". */
export function relativeTime(at: number, now: number): string {
  const ms = at - now;
  if (ms <= 30_000) return "now";
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `in ${hours} h`;
  return `in ${Math.round(hours / 24)} d`;
}

/** What the row says after the schedule: paused, listening, or when it runs next. */
export function taskTiming(task: ScheduledTask, now: number): string {
  if (!task.enabled) return "Paused";
  if (task.schedule.type === "webhook") return "Listening";
  return task.nextRunAt === null
    ? "Not scheduled"
    : `Next run ${relativeTime(task.nextRunAt, now)}`;
}
