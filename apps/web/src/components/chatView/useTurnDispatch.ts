import { useState, useRef } from "react";
import { useLocalDispatchState } from "./useLocalDispatchState";
import { deriveActiveWorkStartedAt } from "../../session-logic";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadActivity } from "./useThreadActivity";

/** Whether this thread is sending, working or rewinding. */
export function useTurnDispatch({
  thread,
  activity,
}: {
  thread: ActiveThreadState;
  activity: ThreadActivity;
}) {
  const { activeThread, activeLatestTurn, phase, threadError } = thread;
  const { activePendingApproval, activePendingUserInput } = activity;
  const [isConnecting, _setIsConnecting] = useState(false);
  const [isRevertingCheckpoint, setIsRevertingCheckpoint] = useState(false);
  const sendInFlightRef = useRef(false);
  const {
    beginLocalDispatch,
    resetLocalDispatch,
    settleLocalDispatch,
    localDispatchStartedAt,
    isPreparingWorktree,
    isSendBusy,
    isSendAccepted,
  } = useLocalDispatchState({
    activeThread,
    activeLatestTurn,
    phase,
    activePendingApproval: activePendingApproval?.requestId ?? null,
    activePendingUserInput: activePendingUserInput?.requestId ?? null,
    threadError,
  });
  const isWorking = phase === "running" || isSendBusy || isConnecting || isRevertingCheckpoint;
  const activeWorkStartedAt = deriveActiveWorkStartedAt(
    activeLatestTurn,
    activeThread?.session ?? null,
    localDispatchStartedAt,
  );

  return {
    isConnecting,
    isRevertingCheckpoint,
    setIsRevertingCheckpoint,
    sendInFlightRef,
    beginLocalDispatch,
    resetLocalDispatch,
    settleLocalDispatch,
    isPreparingWorktree,
    isSendBusy,
    isSendAccepted,
    isWorking,
    activeWorkStartedAt,
  };
}

export type TurnDispatch = ReturnType<typeof useTurnDispatch>;
