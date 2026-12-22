import { useRef, useMemo, useCallback } from "react";
import { scopeThreadRef } from "@loop/runtime/environment";
import { useThreadProposedPlans } from "../../state/entities";
import {
  findLatestProposedPlan,
  findSidebarProposedPlan,
  deriveActivePlanState,
  hasActionableProposedPlan,
} from "../../session-logic";
import { useRightPanelStore } from "../../rightPanelStore";
import type { Thread } from "../../types";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { ThreadActivity } from "./useThreadActivity";

type ThreadPlanCatalogEntry = Pick<Thread, "id" | "proposedPlans">;

/** The plan and task list of the thread, and the plan surface's open state. */
export function useThreadPlan({
  thread,
  panel,
  activity,
}: {
  thread: ActiveThreadState;
  panel: RightPanelState;
  activity: ThreadActivity;
}) {
  const { activeLatestTurn, activeThread, latestTurnSettled, interactionMode, activeThreadRef } =
    thread;
  const { planSidebarOpen, setMaximizedRightPanelThreadKey } = panel;
  const { threadActivities, pendingUserInputs } = activity;
  // Tracks whether the user explicitly dismissed the sidebar for the active turn.
  const planSidebarDismissedForTurnRef = useRef<string | null>(null);
  // When set, the thread-change reset effect will open the sidebar instead of closing it.
  // Used by "Implement in a new thread" to carry the sidebar-open intent across navigation.
  const planSidebarOpenOnNextThreadRef = useRef(false);
  const sourcePlanThreadRef = useMemo(() => {
    const sourceThreadId = activeLatestTurn?.sourceProposedPlan?.threadId;
    if (!activeThread || !sourceThreadId || sourceThreadId === activeThread.id) {
      return null;
    }
    return scopeThreadRef(activeThread.environmentId, sourceThreadId);
  }, [activeLatestTurn?.sourceProposedPlan?.threadId, activeThread]);
  const sourceThreadProposedPlans = useThreadProposedPlans(sourcePlanThreadRef);
  const threadPlanCatalog = useMemo<ThreadPlanCatalogEntry[]>(() => {
    if (!activeThread) {
      return [];
    }
    const entries: ThreadPlanCatalogEntry[] = [
      { id: activeThread.id, proposedPlans: activeThread.proposedPlans },
    ];
    if (sourcePlanThreadRef) {
      entries.push({
        id: sourcePlanThreadRef.threadId,
        proposedPlans: sourceThreadProposedPlans,
      });
    }
    return entries;
  }, [activeThread, sourcePlanThreadRef, sourceThreadProposedPlans]);
  const activeProposedPlan = useMemo(() => {
    if (!latestTurnSettled) {
      return null;
    }
    return findLatestProposedPlan(
      activeThread?.proposedPlans ?? [],
      activeLatestTurn?.turnId ?? null,
    );
  }, [activeLatestTurn?.turnId, activeThread?.proposedPlans, latestTurnSettled]);
  const sidebarProposedPlan = useMemo(
    () =>
      findSidebarProposedPlan({
        threads: threadPlanCatalog,
        latestTurn: activeLatestTurn,
        latestTurnSettled,
        threadId: activeThread?.id ?? null,
      }),
    [activeLatestTurn, activeThread?.id, latestTurnSettled, threadPlanCatalog],
  );
  const activePlan = useMemo(
    () => deriveActivePlanState(threadActivities, activeLatestTurn?.turnId ?? undefined),
    [activeLatestTurn?.turnId, threadActivities],
  );
  const planSidebarLabel = sidebarProposedPlan || interactionMode === "plan" ? "Plan" : "Tasks";
  // loop has no plan MODE, so the old `interactionMode === "plan"` gate could
  // never be true and the implement prompt never appeared. The trigger loop
  // actually has is a DELIVERED plan: the plan tool ends the turn with the
  // document as its input (packages/core/src/tools/plan.ts), and the terminal
  // offers implement/discuss at exactly that point regardless of which agent
  // produced it.
  const showPlanFollowUpPrompt =
    pendingUserInputs.length === 0 &&
    latestTurnSettled &&
    hasActionableProposedPlan(activeProposedPlan);
  const dismissPlanSidebarForCurrentTurn = useCallback(() => {
    planSidebarDismissedForTurnRef.current =
      activePlan?.turnId ?? sidebarProposedPlan?.turnId ?? "__dismissed__";
  }, [activePlan?.turnId, sidebarProposedPlan?.turnId]);
  const togglePlanSidebar = useCallback(() => {
    if (!activeThreadRef) return;
    if (planSidebarOpen) {
      dismissPlanSidebarForCurrentTurn();
    } else {
      planSidebarDismissedForTurnRef.current = null;
    }
    useRightPanelStore.getState().toggle(activeThreadRef, "plan");
  }, [activeThreadRef, dismissPlanSidebarForCurrentTurn, planSidebarOpen]);
  const closePlanSidebar = useCallback(() => {
    if (!activeThreadRef) return;
    setMaximizedRightPanelThreadKey(null);
    useRightPanelStore.getState().close(activeThreadRef);
    dismissPlanSidebarForCurrentTurn();
  }, [activeThreadRef, dismissPlanSidebarForCurrentTurn, setMaximizedRightPanelThreadKey]);

  return {
    planSidebarDismissedForTurnRef,
    planSidebarOpenOnNextThreadRef,
    activeProposedPlan,
    sidebarProposedPlan,
    activePlan,
    planSidebarLabel,
    showPlanFollowUpPrompt,
    dismissPlanSidebarForCurrentTurn,
    togglePlanSidebar,
    closePlanSidebar,
  };
}

export type ThreadPlan = ReturnType<typeof useThreadPlan>;
