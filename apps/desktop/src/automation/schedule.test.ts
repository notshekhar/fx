/** When tasks run next, and what counts as missed — in this machine's time zone. */
import { describe, expect, test } from "bun:test";

import { currentFixedTimeSlot, isMissedFixedTimeRun, isSameSchedule, nextRunAt, MISSED_FIXED_TIME_GRACE_MS } from "./schedule.js";

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const MINUTE = 60_000;

describe("nextRunAt", () => {
  test("a daily time runs later today, or tomorrow once it has passed", () => {
    const daily = { type: "fixed_time", timeOfDay: "09:30" } as const;
    expect(nextRunAt(daily, at(2026, 12, 21, 8))).toBe(at(2026, 12, 21, 9, 30));
    expect(nextRunAt(daily, at(2026, 12, 21, 9, 30))).toBe(at(2026, 12, 22, 9, 30));
  });

  test("weekdays skip the weekend", () => {
    // 2026-12-25 is a Friday.
    const weekdays = { type: "fixed_time", timeOfDay: "09:00", weekdays: [1, 2, 3, 4, 5] } as const;
    expect(nextRunAt(weekdays, at(2026, 12, 25, 10))).toBe(at(2026, 12, 28, 9));
  });

  test("an interval keeps the cadence of the slot that was due, skipping slots that passed", () => {
    const hourly = { type: "interval", everyMs: 60 * MINUTE } as const;
    expect(nextRunAt(hourly, 1_000)).toBe(1_000 + 60 * MINUTE);
    const due = at(2026, 12, 21, 10);
    expect(nextRunAt(hourly, due + 5 * MINUTE, due)).toBe(due + 60 * MINUTE);
    expect(nextRunAt(hourly, due + 150 * MINUTE, due)).toBe(due + 180 * MINUTE);
  });

  test("a one-off time runs once, only while it is still ahead; a webhook never has a time", () => {
    expect(nextRunAt({ type: "once", runAt: 5_000 }, 1_000)).toBe(5_000);
    expect(nextRunAt({ type: "once", runAt: 5_000 }, 5_000)).toBeNull();
    expect(nextRunAt({ type: "webhook", signature: null }, 1_000)).toBeNull();
  });
});

describe("missed runs", () => {
  const daily = { type: "fixed_time", timeOfDay: "02:00" } as const;
  const slot = at(2026, 12, 21, 2);

  test("a fixed time up to 10 minutes late still runs; later than that it is missed", () => {
    expect(isMissedFixedTimeRun(daily, slot, slot + MISSED_FIXED_TIME_GRACE_MS)).toBe(false);
    expect(isMissedFixedTimeRun(daily, slot, slot + MISSED_FIXED_TIME_GRACE_MS + 1)).toBe(true);
    expect(isMissedFixedTimeRun({ type: "interval", everyMs: MINUTE }, slot, slot + 99 * MINUTE)).toBe(false);
  });

  test("back in time for a later slot, that slot still runs", () => {
    expect(currentFixedTimeSlot(daily, at(2026, 12, 22, 2, 5))).toBe(at(2026, 12, 22, 2));
    expect(currentFixedTimeSlot(daily, at(2026, 12, 22, 3))).toBeNull();
  });
});

test("an edit that keeps the same times keeps the pending run", () => {
  expect(isSameSchedule({ type: "fixed_time", timeOfDay: "9:05" }, { type: "fixed_time", timeOfDay: "09:05", weekdays: [0, 1, 2, 3, 4, 5, 6] })).toBe(
    true,
  );
  expect(isSameSchedule({ type: "interval", everyMs: MINUTE }, { type: "interval", everyMs: 2 * MINUTE })).toBe(false);
});
