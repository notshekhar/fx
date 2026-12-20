import { describe, expect, test } from "bun:test";

import type { ScheduledTask } from "../../loop/automation";
import {
  draftFromTask,
  emptyDraft,
  inputFromDraft,
  newFilter,
  scheduleLabel,
  taskTiming,
} from "./scheduledTaskForm";

const NOW = new Date(2026, 11, 21, 10, 0).getTime();
const base = emptyDraft({ cwd: "/work/app", model: "claude-code/default", now: NOW });

const task = (patch: Partial<ScheduledTask>): ScheduledTask => ({
  id: "t1",
  title: "Nightly",
  prompt: "check",
  enabled: true,
  schedule: { type: "interval", everyMs: 3_600_000 },
  cwd: "/work/app",
  model: "claude-code/default",
  threadMode: "new_thread",
  threadId: null,
  sendMode: "queue",
  nextRunAt: NOW + 5 * 60_000,
  lastRunAt: null,
  lastRunStatus: "never",
  lastRunError: null,
  runCount: 0,
  ...patch,
});

describe("the task form", () => {
  test("weekdays at a time saves as a fixed time, and every day leaves the days out", () => {
    const weekdays = inputFromDraft(
      { ...base, title: "Triage", prompt: "triage", timeOfDay: "09:30", weekdays: [5, 1, 2, 3, 4] },
      null,
    );
    expect(weekdays).toEqual({
      input: expect.objectContaining({
        schedule: { type: "fixed_time", timeOfDay: "09:30", weekdays: [1, 2, 3, 4, 5] },
      }),
    });
    const daily = inputFromDraft({ ...base, title: "Daily", prompt: "go" }, null);
    expect("input" in daily && daily.input.schedule).toEqual({
      type: "fixed_time",
      timeOfDay: "09:00",
    });
  });

  test("says what to fix first", () => {
    expect(inputFromDraft(base, null)).toEqual({ error: "Name is required." });
    expect(
      inputFromDraft(
        { ...base, title: "x", prompt: "y", scheduleMode: "interval", intervalMinutes: "0" },
        null,
      ),
    ).toEqual({
      error: "Run every must be a whole number of minutes, at least 1.",
    });
    expect(
      inputFromDraft(
        { ...base, title: "x", prompt: "y", scheduleMode: "webhook", requireSignature: true },
        null,
      ),
    ).toEqual({
      error: "Enter the secret the sender signs requests with.",
    });
  });

  test("a webhook task round-trips with its signature and filters; a blank secret keeps the saved one", () => {
    const saved = task({
      schedule: {
        type: "webhook",
        signature: { header: "x-hub-signature-256", prefix: "sha256=", encoding: "hex" },
        filters: [{ path: "body.action", op: "in", value: ["opened", "reopened"] }],
      },
      webhook: { path: "/hooks/tasks/t1/x", url: null, hasSecret: true },
    });
    const draft = draftFromTask(saved, NOW);
    expect(draft.filters[0]).toMatchObject({
      path: "body.action",
      op: "in",
      value: "opened, reopened",
    });
    const result = inputFromDraft(
      {
        ...draft,
        filters: [
          ...draft.filters,
          { ...newFilter(), path: "headers.x-github-event", value: "issues" },
        ],
      },
      saved,
    );
    expect("input" in result && result.input).toMatchObject({
      id: "t1",
      schedule: {
        type: "webhook",
        filters: [
          { path: "body.action", op: "in", value: ["opened", "reopened"] },
          { path: "headers.x-github-event", op: "equals", value: "issues" },
        ],
      },
    });
    expect("input" in result && result.input.webhookSecret).toBeUndefined();
  });
});

test("rows read like t3code's", () => {
  expect(scheduleLabel({ type: "interval", everyMs: 21_600_000 })).toBe("Every 360 min");
  expect(
    scheduleLabel({ type: "fixed_time", timeOfDay: "09:30", weekdays: [1, 2, 3, 4, 5] }),
  ).toStartWith("Weekdays at ");
  expect(scheduleLabel({ type: "fixed_time", timeOfDay: "09:30", weekdays: [1, 3] })).toStartWith(
    "Mon, Wed at ",
  );
  expect(taskTiming(task({}), NOW)).toBe("Next run in 5 min");
  expect(taskTiming(task({ enabled: false }), NOW)).toBe("Paused");
  expect(taskTiming(task({ schedule: { type: "webhook", signature: null } }), NOW)).toBe(
    "Listening",
  );
});
