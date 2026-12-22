import { effectiveSettled, effectiveSnoozed } from "@loop/runtime/state/thread-settled";
import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useClientSettings } from "../../hooks/useSettings";
import { useNowMinute } from "../../hooks/useNowMinute";
import {
  firstValidTimestampMs,
  sortSettledThreadsForSidebarV2,
  sortThreadsForSidebarV2,
} from "../Sidebar.logic";
import { threadKeyOf, threadProjectKey } from "./threadKeys";
import { type ServerConfigs, threadSupports } from "./threadCapabilities";

type ChangeRequestStates = ReadonlyMap<string, "open" | "closed" | "merged">;

// PR states stream in per-row (rows own the VCS subscriptions); a merged or
// closed PR auto-settles its thread on the next partition.
function useChangeRequestStates() {
  const [changeRequestStateByKey, setChangeRequestStateByKey] = useState<ChangeRequestStates>(
    () => new Map(),
  );
  const handleChangeRequestState = useCallback(
    (threadKey: string, state: "open" | "closed" | "merged" | null) => {
      setChangeRequestStateByKey((current) => {
        if ((current.get(threadKey) ?? null) === state) return current;
        const next = new Map(current);
        if (state === null) {
          next.delete(threadKey);
        } else {
          next.set(threadKey, state);
        }
        return next;
      });
    },
    [],
  );
  return { changeRequestStateByKey, handleChangeRequestState };
}

// Settled threads stay in the live shell stream (settled ≠ archived), so
// the partition works directly off live shells: no archived-snapshot
// merging, no optimistic holds. Archived threads remain hidden here —
// archive keeps its original "remove from sidebar" meaning.
function partitionThreads(input: {
  threads: readonly EnvironmentThreadShell[];
  scopedProjectKeys: ReadonlySet<string> | null;
  serverConfigs: ServerConfigs;
  changeRequestStateByKey: ChangeRequestStates;
  autoSettleAfterDays: ReturnType<typeof useAutoSettleAfterDays>;
  /** Quantized to the minute, for the day-granular settle rules. */
  now: string;
  /** The real clock, for second-precise snooze wakes. */
  preciseNow: string;
}) {
  const { autoSettleAfterDays, now, preciseNow, scopedProjectKeys, serverConfigs } = input;
  const visible = input.threads.filter(
    (thread) =>
      thread.archivedAt === null &&
      (scopedProjectKeys === null || scopedProjectKeys.has(threadProjectKey(thread))),
  );
  const active: EnvironmentThreadShell[] = [];
  const snoozed: EnvironmentThreadShell[] = [];
  const settled: EnvironmentThreadShell[] = [];
  for (const thread of visible) {
    // Threads on servers without the settlement capability (old server,
    // or descriptor not loaded yet) never classify as settled: the user
    // could neither un-settle nor pin them, so auto-settling them would
    // strand rows in a tail with no working affordances.
    const supportsSettlement = threadSupports(serverConfigs, thread, "threadSettlement");
    const supportsSnooze = threadSupports(serverConfigs, thread, "threadSnooze");
    const changeRequestState = input.changeRequestStateByKey.get(threadKeyOf(thread)) ?? null;
    // Snooze outranks settled classification: an explicitly snoozed thread
    // belongs to the shelf even if it would also auto-settle (the shelf's
    // wake time is a stronger statement about when it matters again).
    if (supportsSnooze && effectiveSnoozed(thread, { now: preciseNow })) {
      snoozed.push(thread);
    } else if (
      supportsSettlement &&
      effectiveSettled(thread, { now, autoSettleAfterDays, changeRequestState })
    ) {
      settled.push(thread);
    } else {
      active.push(thread);
    }
  }
  return {
    activeThreads: sortThreadsForSidebarV2(active),
    // Soonest wake first: "what comes back next" is the shelf's question.
    snoozedThreads: snoozed.toSorted(
      (left, right) =>
        firstValidTimestampMs(left.snoozedUntil ?? null) -
        firstValidTimestampMs(right.snoozedUntil ?? null),
    ),
    settledThreads: sortSettledThreadsForSidebarV2(settled),
    snoozeNow: preciseNow,
  };
}

function useAutoSettleAfterDays() {
  return useClientSettings((s) => s.sidebarAutoSettleAfterDays);
}

// Arm a timeout for the earliest upcoming wake so the shelf empties the
// moment a snooze expires instead of on the next minute tick. Sorted
// soonest-first, so entry 0 is the boundary.
function useWakeTimer(snoozedThreads: readonly EnvironmentThreadShell[], onWake: () => void) {
  useEffect(() => {
    const nextWakeAtMs =
      snoozedThreads.length > 0 && snoozedThreads[0]?.snoozedUntil != null
        ? Date.parse(snoozedThreads[0].snoozedUntil)
        : Number.NaN;
    if (Number.isNaN(nextWakeAtMs)) return;
    // setTimeout delays are signed 32-bit: anything larger overflows and
    // fires immediately, turning a far-future wake (event-condition snoozes
    // synced from elsewhere) into a tight re-arm loop. Clamped, the timer
    // just re-arms every ~24.8 days until the wake is in range.
    const delayMs = Math.min(Math.max(0, nextWakeAtMs - Date.now()) + 50, 2_147_483_647);
    const id = window.setTimeout(onWake, delayMs);
    return () => window.clearTimeout(id);
  }, [onWake, snoozedThreads]);
}

/** The sidebar's three sections: active, snoozed and settled. */
export function useThreadPartition(input: {
  threads: readonly EnvironmentThreadShell[];
  scopedProjectKeys: ReadonlySet<string> | null;
  serverConfigs: ServerConfigs;
}) {
  "use no memo"; // The partition reads the clock when the wake tick or the minute changes.
  const { scopedProjectKeys, serverConfigs, threads } = input;
  const autoSettleAfterDays = useAutoSettleAfterDays();
  // now is quantized to the minute so effectiveSettled memoization doesn't
  // churn on every render; auto-settle thresholds are day-granular anyway.
  const nowMinute = useNowMinute();
  // Snooze wake times are second-precise, so classifying with the quantized
  // minute would hold a woken thread on the shelf for up to a minute. The
  // tick is a plain counter bumped exactly at the next wake boundary (armed
  // below, after the partition knows the boundary); the partition reads a
  // fresh clock whenever it recomputes.
  const [snoozeWakeTick, bumpSnoozeWakeTick] = useState(0);
  const wake = useCallback(() => bumpSnoozeWakeTick((tick) => tick + 1), []);
  const { changeRequestStateByKey, handleChangeRequestState } = useChangeRequestStates();

  const partition = useMemo(() => {
    // Snooze classification uses a REAL clock, not the quantized minute:
    // wake times are second-precise and a woken thread must not linger on
    // the shelf for the rest of the minute. snoozeWakeTick re-runs this
    // memo exactly at the next wake boundary.
    void snoozeWakeTick;
    return partitionThreads({
      threads,
      scopedProjectKeys,
      serverConfigs,
      changeRequestStateByKey,
      autoSettleAfterDays,
      now: `${nowMinute}:00.000Z`,
      preciseNow: new Date().toISOString(),
    });
  }, [
    autoSettleAfterDays,
    changeRequestStateByKey,
    nowMinute,
    scopedProjectKeys,
    serverConfigs,
    snoozeWakeTick,
    threads,
  ]);
  useWakeTimer(partition.snoozedThreads, wake);
  return { ...partition, handleChangeRequestState };
}
