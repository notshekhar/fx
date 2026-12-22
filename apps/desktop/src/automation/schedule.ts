/**
 * When a scheduled task runs next, copied from t3code's
 * `apps/server/src/scheduledTasks/Schedule.ts`: fixed times in this
 * machine's time zone, intervals that keep the cadence of the slot that was
 * due, one-off times, and webhooks (which have no time at all).
 */

export interface WebhookSignature {
  /** The header carrying the signature, such as `x-hub-signature-256`. */
  readonly header: string;
  readonly encoding: "hex" | "base64";
  /** Text before the digest, such as `sha256=`; empty for none. */
  readonly prefix: string;
}

export type WebhookFilter =
  | { readonly path: string; readonly op: "equals" | "notEquals" | "startsWith"; readonly value: string }
  | { readonly path: string; readonly op: "in"; readonly value: readonly string[] }
  | { readonly path: string; readonly op: "exists" };

export type Schedule =
  | { readonly type: "interval"; readonly everyMs: number }
  /** `timeOfDay` is HH:MM; weekdays 0 = Sunday, none or all seven = every day. */
  | { readonly type: "fixed_time"; readonly timeOfDay: string; readonly weekdays?: readonly number[] }
  /** `runAt` is epoch milliseconds. */
  | { readonly type: "once"; readonly runAt: number }
  | {
      readonly type: "webhook";
      readonly signature: WebhookSignature | null;
      readonly filters?: readonly WebhookFilter[];
    };

const MINUTE_MS = 60_000;

/** t3code's floor: an interval shorter than a minute runs every minute. */
export const MIN_INTERVAL_MS = MINUTE_MS;

/**
 * A fixed-time run more than this late is skipped rather than run, as
 * t3code does ("skipped if missed by >10 minutes while offline"): a nightly
 * job should not fire at lunch because the laptop was shut overnight.
 */
export const MISSED_FIXED_TIME_GRACE_MS = 10 * MINUTE_MS;

export function parseTimeOfDay(value: string): { hour: number; minute: number } | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/**
 * The next time after `from`. An interval given the slot that was due
 * (`intervalDueAt`) counts from that slot, so a late tick doesn't push every
 * later run back; slots that already passed are skipped.
 */
export function nextRunAt(schedule: Schedule, from: number, intervalDueAt?: number): number | null {
  switch (schedule.type) {
    case "webhook":
      return null;
    case "once":
      return schedule.runAt > from ? schedule.runAt : null;
    case "interval": {
      const every = Math.max(schedule.everyMs, MIN_INTERVAL_MS);
      if (intervalDueAt === undefined) return from + every;
      const elapsed = from - intervalDueAt;
      if (elapsed < 0) return intervalDueAt;
      return from + (every - (elapsed % every));
    }
    case "fixed_time":
      return nextFixedTime(schedule, from);
  }
}

function nextFixedTime(schedule: Extract<Schedule, { type: "fixed_time" }>, from: number): number | null {
  const time = parseTimeOfDay(schedule.timeOfDay);
  if (!time) return null;
  const days = schedule.weekdays && schedule.weekdays.length > 0 ? new Set(schedule.weekdays) : null;
  // Day and time set together on a local Date, so a daylight-saving change
  // lands on the wall time asked for.
  for (let offset = 0; offset <= 7; offset++) {
    const candidate = new Date(from);
    candidate.setDate(candidate.getDate() + offset);
    candidate.setHours(time.hour, time.minute, 0, 0);
    if (days && !days.has(candidate.getDay())) continue;
    if (candidate.getTime() > from) return candidate.getTime();
  }
  return null;
}

/** A fixed-time slot that is more than the grace period late. */
export function isMissedFixedTimeRun(schedule: Schedule, dueAt: number, now: number): boolean {
  return schedule.type === "fixed_time" && now - dueAt > MISSED_FIXED_TIME_GRACE_MS;
}

/**
 * The fixed-time slot `now` is still on time for, if any: oren back after
 * missing one slot can be in time for a later one.
 */
export function currentFixedTimeSlot(schedule: Schedule, now: number): number | null {
  if (schedule.type !== "fixed_time") return null;
  const slot = nextRunAt(schedule, now - MISSED_FIXED_TIME_GRACE_MS - 1);
  return slot !== null && slot <= now ? slot : null;
}

/** Whether two schedules fire at the same times, so an edit keeps the pending run. */
export function isSameSchedule(a: Schedule, b: Schedule): boolean {
  return JSON.stringify(timesOf(a)) === JSON.stringify(timesOf(b));
}

function timesOf(schedule: Schedule): unknown {
  switch (schedule.type) {
    case "interval":
      return ["interval", Math.max(schedule.everyMs, MIN_INTERVAL_MS)];
    case "once":
      return ["once", schedule.runAt];
    case "webhook":
      return ["webhook"];
    case "fixed_time": {
      const days = [...new Set(schedule.weekdays ?? [])].sort();
      return ["fixed", parseTimeOfDay(schedule.timeOfDay), days.length === 7 ? [] : days];
    }
  }
}
