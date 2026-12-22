import { useEffect } from "react";
import { useRightPanelStore } from "../../rightPanelStore";
import type { ChatPreferences } from "./useChatPreferences";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { ThreadPlan } from "./useThreadPlan";

/** Opens the plan surface when a thread or a turn asks for it. */
export function usePlanSurfaceSync({
  prefs,
  thread,
  panel,
  plan,
}: {
  prefs: ChatPreferences;
  thread: ActiveThreadState;
  panel: RightPanelState;
  plan: ThreadPlan;
}) {
  const { autoOpenPlanSidebar } = prefs;
  const { activeThreadRef, activeThread, activeLatestTurn } = thread;
  const { planSidebarOpen } = panel;
  const {
    planSidebarOpenOnNextThreadRef,
    planSidebarDismissedForTurnRef,
    activePlan,
    sidebarProposedPlan,
  } = plan;
  useEffect(() => {
    if (planSidebarOpenOnNextThreadRef.current) {
      planSidebarOpenOnNextThreadRef.current = false;
      if (activeThreadRef) {
        useRightPanelStore.getState().open(activeThreadRef, "plan");
      }
    }
    planSidebarDismissedForTurnRef.current = null;
    // activeThreadRef resets transitively with the active thread.
  }, [activeThread?.id, planSidebarDismissedForTurnRef, planSidebarOpenOnNextThreadRef]);

  // Auto-open the plan sidebar when plan/todo steps arrive for the current turn.
  // Don't auto-open for plans carried over from a previous turn (the user can open manually).
  useEffect(() => {
    if (!autoOpenPlanSidebar) return;
    if (!activePlan) return;
    if (planSidebarOpen) return;
    const latestTurnId = activeLatestTurn?.turnId ?? null;
    if (latestTurnId && activePlan.turnId !== latestTurnId) return;
    const turnKey = activePlan.turnId ?? sidebarProposedPlan?.turnId ?? "__dismissed__";
    if (planSidebarDismissedForTurnRef.current === turnKey) return;
    if (activeThreadRef) {
      useRightPanelStore.getState().open(activeThreadRef, "plan");
    }
  }, [
    planSidebarDismissedForTurnRef,
    activePlan,
    activeLatestTurn?.turnId,
    activeThreadRef,
    autoOpenPlanSidebar,
    planSidebarOpen,
    sidebarProposedPlan?.turnId,
  ]);
}
