import { scopedThreadKey, scopeProjectRef, scopeThreadRef } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import { useCallback, useRef } from "react";
import { useRouter } from "@tanstack/react-router";
import { useThreadActions } from "../../hooks/useThreadActions";
import { type SnoozePreset, snoozeWakeDescription } from "../Sidebar.snooze";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { showCommandFailure } from "./sidebarToasts";
import type { LiveSidebarRef } from "./useLiveSidebar";

// Parking the thread you're looking at (settle or snooze) moves you
// forward: the next remaining card (never a settled or snoozed row, never
// one leaving in the same batch), or a fresh draft in this project when it
// was the last active one. Callers snapshot the plan BEFORE the command
// mutates the partition; background parks never navigate (null plan).
function useForwardNavigation(
  liveRef: LiveSidebarRef,
  navigateToThread: (threadRef: ScopedThreadRef) => void,
) {
  const router = useRouter();
  return useCallback(
    (threadKey: string, coParkingKeys?: ReadonlySet<string>): (() => void) | null => {
      const live = liveRef.current;
      if (live.routeThreadKey !== threadKey) return null;
      const shell = live.threadByKey.get(threadKey);
      const orderedKeys = live.orderedThreadKeys;
      const settledKeys = live.settledThreadKeys;
      const snoozedKeys = live.snoozedThreadKeys;
      const currentIndex = orderedKeys.indexOf(threadKey);
      const nextCardKey =
        currentIndex === -1
          ? null
          : ([...orderedKeys.slice(currentIndex + 1), ...orderedKeys.slice(0, currentIndex)].find(
              (key) => !settledKeys.has(key) && !snoozedKeys.has(key) && !coParkingKeys?.has(key),
            ) ?? null);
      const nextThread = nextCardKey ? live.threadByKey.get(nextCardKey) : null;
      return nextThread
        ? () => navigateToThread(scopeThreadRef(nextThread.environmentId, nextThread.id))
        : shell
          ? () =>
              void liveRef.current.handleNewThread(
                scopeProjectRef(shell.environmentId, shell.projectId),
              )
          : () => void router.navigate({ to: "/" });
    },
    [liveRef, navigateToThread, router],
  );
}

export type ThreadActions = ReturnType<typeof useThreadActions>;
type ThreadCommandResult = Awaited<ReturnType<ThreadActions["settleThread" | "snoozeThread"]>>;

/**
 * Runs a command that parks a thread, once per thread at a time: double clicks
 * and repeated menu picks must not dispatch a second one that fails and toasts
 * a false error. Parking the open thread then moves you forward.
 */
function useParkThread(
  liveRef: LiveSidebarRef,
  planForwardNavigation: ReturnType<typeof useForwardNavigation>,
) {
  const parkingThreadKeysRef = useRef(new Set<string>());
  return useCallback(
    async (input: {
      threadRef: ScopedThreadRef;
      coParkingKeys: ReadonlySet<string> | undefined;
      run: () => Promise<ThreadCommandResult>;
      failureTitle: string;
      onParked?: () => void;
    }) => {
      const threadKey = scopedThreadKey(input.threadRef);
      if (parkingThreadKeysRef.current.has(threadKey)) return;
      parkingThreadKeysRef.current.add(threadKey);
      try {
        const navigateForward = planForwardNavigation(threadKey, input.coParkingKeys);
        const result = await input.run();
        if (result._tag === "Failure") {
          // Never navigate away from a thread that did not park.
          showCommandFailure(input.failureTitle, result);
          return;
        }
        input.onParked?.();
        // Only move forward if the user is still on the parked thread —
        // a navigation made during the await wins over ours.
        if (liveRef.current.routeThreadKey === threadKey) {
          navigateForward?.();
        }
      } finally {
        parkingThreadKeysRef.current.delete(threadKey);
      }
    },
    [liveRef, planForwardNavigation],
  );
}

/** Settling and snoozing threads, and taking either back. */
export function useParkThreads(
  liveRef: LiveSidebarRef,
  navigateToThread: (threadRef: ScopedThreadRef) => void,
  threadActions: ThreadActions,
) {
  const { settleThread, snoozeThread, unsettleThread, unsnoozeThread } = threadActions;
  const planForwardNavigation = useForwardNavigation(liveRef, navigateToThread);
  // Separate guards: a settle in flight never held back a snooze.
  const parkSettled = useParkThread(liveRef, planForwardNavigation);
  const parkSnoozed = useParkThread(liveRef, planForwardNavigation);

  const attemptSettle = useCallback(
    (threadRef: ScopedThreadRef, opts: { coSettlingKeys?: ReadonlySet<string> } = {}) => {
      void parkSettled({
        threadRef,
        coParkingKeys: opts.coSettlingKeys,
        run: () => settleThread(threadRef),
        failureTitle: "Failed to settle thread",
      });
    },
    [parkSettled, settleThread],
  );
  const attemptUnsettle = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        const result = await unsettleThread(threadRef);
        if (result._tag === "Failure") showCommandFailure("Failed to un-settle thread", result);
      })();
    },
    [unsettleThread],
  );
  const attemptUnsnooze = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        const result = await unsnoozeThread(threadRef);
        if (result._tag === "Failure") showCommandFailure("Failed to wake thread", result);
      })();
    },
    [unsnoozeThread],
  );
  const attemptSnooze = useCallback(
    (
      threadRef: ScopedThreadRef,
      preset: SnoozePreset,
      opts: { coSnoozingKeys?: ReadonlySet<string> } = {},
    ) => {
      void parkSnoozed({
        threadRef,
        coParkingKeys: opts.coSnoozingKeys,
        run: () => snoozeThread(threadRef, preset.snoozedUntil),
        failureTitle: "Failed to snooze thread",
        onParked: () => {
          // Snooze hides the row, so the toast is the only confirmation —
          // and the Undo is the escape hatch for a mis-click.
          toastManager.add(
            stackedThreadToast({
              type: "success",
              title: `Snoozed until ${snoozeWakeDescription(preset.snoozedUntil, new Date())}`,
              timeout: 5_000,
              actionProps: {
                children: "Undo",
                onClick: () => attemptUnsnooze(threadRef),
              },
            }),
          );
        },
      });
    },
    [attemptUnsnooze, parkSnoozed, snoozeThread],
  );
  return { attemptSettle, attemptUnsettle, attemptSnooze, attemptUnsnooze };
}

export type ParkThreads = ReturnType<typeof useParkThreads>;
