/**
 * The timer behind scheduled tasks. It wakes at the soonest due time (at
 * least once a minute, so a sleeping laptop or a clock change is noticed),
 * runs what is due and moves each task to its next time.
 *
 * Missed runs follow t3code: a fixed-time slot more than 10 minutes late is
 * skipped and says so (unless oren is back in time for a later slot); a
 * one-off time runs as soon as oren is back; an interval runs once and keeps
 * its cadence from the slot that was due.
 */
import type { ScheduledTaskRow, Store } from "../store/index.js";
import { currentFixedTimeSlot, isMissedFixedTimeRun, nextRunAt } from "./schedule.js";

/** Time and timers, faked in tests. */
export interface Clock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** The longest the timer sleeps, so a wall-clock jump is caught within a minute. */
const MAX_SLEEP_MS = 60_000;

export const MISSED_RUN_ERROR = "Missed a scheduled run because oren was not running at that time.";

/** Runs a due task; `nextRunAt` is the time after this run. */
export type RunDue = (task: ScheduledTaskRow, nextRunAt: number | null) => void;

export class Scheduler {
  readonly #store: Store;
  readonly #clock: Clock;
  readonly #run: RunDue;
  readonly #changed: () => void;
  #timer: unknown;
  #started = false;

  constructor(deps: { store: Store; clock: Clock; run: RunDue; changed: () => void }) {
    this.#store = deps.store;
    this.#clock = deps.clock;
    this.#run = deps.run;
    this.#changed = deps.changed;
  }

  start(): void {
    this.#started = true;
    this.tick();
  }

  stop(): void {
    this.#started = false;
    this.#clock.clearTimeout(this.#timer);
  }

  /** Runs what is due now, then sleeps until the next due time. */
  tick(): void {
    const now = this.#clock.now();
    for (const task of this.#store.scheduledTasks.due(now)) this.#runDue(task, now);
    this.rearm();
  }

  /** A task's times changed: sleep until the new soonest one. */
  rearm(): void {
    if (!this.#started) return;
    this.#clock.clearTimeout(this.#timer);
    const next = this.#store.scheduledTasks.nextDue();
    const delay = next === null ? MAX_SLEEP_MS : Math.min(Math.max(next - this.#clock.now(), 0), MAX_SLEEP_MS);
    this.#timer = this.#clock.setTimeout(() => this.tick(), delay);
  }

  #runDue(task: ScheduledTaskRow, now: number): void {
    const dueAt = task.nextRunAt!;
    const slot = isMissedFixedTimeRun(task.schedule, dueAt, now) ? currentFixedTimeSlot(task.schedule, now) : dueAt;
    if (slot === null) {
      this.#store.scheduledTasks.setNextRun(task.id, nextRunAt(task.schedule, now), MISSED_RUN_ERROR);
      this.#changed();
      return;
    }
    const next = task.schedule.type === "interval" ? nextRunAt(task.schedule, now, dueAt) : nextRunAt(task.schedule, Math.max(now, slot));
    this.#run(task, next);
  }
}
