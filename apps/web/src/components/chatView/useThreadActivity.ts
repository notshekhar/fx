import { useMemo } from "react";
import { OrchestrationThreadActivity } from "@loop/contracts";
import {
  deriveWorkLogEntries,
  derivePendingApprovals,
  derivePendingUserInputs,
} from "../../session-logic";
import type { ActiveThreadState } from "./useActiveThread";

const EMPTY_ACTIVITIES: OrchestrationThreadActivity[] = [];

/** What the thread's activity log says is happening and what it waits on. */
export function useThreadActivity({ thread }: { thread: ActiveThreadState }) {
  const { activeThread } = thread;
  const threadActivities = activeThread?.activities ?? EMPTY_ACTIVITIES;
  const workLogEntries = useMemo(() => deriveWorkLogEntries(threadActivities), [threadActivities]);
  const pendingApprovals = useMemo(
    () => derivePendingApprovals(threadActivities),
    [threadActivities],
  );
  const pendingUserInputs = useMemo(
    () => derivePendingUserInputs(threadActivities),
    [threadActivities],
  );
  const activePendingUserInput = pendingUserInputs[0] ?? null;
  const activePendingApproval = pendingApprovals[0] ?? null;

  return {
    threadActivities,
    workLogEntries,
    pendingApprovals,
    pendingUserInputs,
    activePendingUserInput,
    activePendingApproval,
  };
}

export type ThreadActivity = ReturnType<typeof useThreadActivity>;
