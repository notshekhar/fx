import { useCallback } from "react";
import {
  type RightPanelSurface,
  selectActiveRightPanelSurface,
  useRightPanelStore,
} from "../../rightPanelStore";
import { disposeScriptSandbox } from "../../sandbox/scriptSandbox";
import { closePreviewSession } from "../preview/closePreviewSession";
import { setActivePreviewTab } from "../../previewStateStore";
import type { ChatViewCommands } from "./threadActions";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { ThreadPlan } from "./useThreadPlan";
import type { RightPanelSurfaces } from "./useRightPanelSurfaces";

/** Closes right panel tabs, ending the shell, page or sandbox each one held. */
export function useCloseRightPanelSurfaces({
  commands,
  thread,
  panel,
  plan,
  surfaces,
}: {
  commands: ChatViewCommands;
  thread: ActiveThreadState;
  panel: RightPanelState;
  plan: ThreadPlan;
  surfaces: RightPanelSurfaces;
}) {
  const { closePreview } = commands;
  const { activeThreadRef } = thread;
  const { activePreviewState, rightPanelState } = panel;
  const { dismissPlanSidebarForCurrentTurn } = plan;
  const { closeTerminalSessions } = surfaces;
  const cleanupRightPanelSurfaces = useCallback(
    (surfaces: readonly RightPanelSurface[]) => {
      if (!activeThreadRef) return;
      if (surfaces.some((surface) => surface.kind === "plan")) {
        dismissPlanSidebarForCurrentTurn();
      }
      closeTerminalSessions(surfaces);

      for (const surface of surfaces) {
        if (surface.kind === "sandbox") disposeScriptSandbox(surface.resourceId);
        if (surface.kind === "preview" && surface.resourceId) {
          void closePreviewSession({
            closePreview,
            snapshot: activePreviewState.sessions[surface.resourceId] ?? null,
            tabId: surface.resourceId,
            threadRef: activeThreadRef,
          });
        }
      }
    },
    [
      activeThreadRef,
      activePreviewState.sessions,
      closePreview,
      closeTerminalSessions,
      dismissPlanSidebarForCurrentTurn,
    ],
  );
  const syncActivePreviewSurface = useCallback(() => {
    if (!activeThreadRef) return;
    const nextActiveSurface = selectActiveRightPanelSurface(
      useRightPanelStore.getState().byThreadKey,
      activeThreadRef,
    );
    if (nextActiveSurface?.kind === "preview" && nextActiveSurface.resourceId) {
      setActivePreviewTab(activeThreadRef, nextActiveSurface.resourceId);
    }
  }, [activeThreadRef]);
  const closeRightPanelSurface = useCallback(
    (surface: RightPanelSurface) => {
      if (!activeThreadRef) return;
      cleanupRightPanelSurfaces([surface]);
      useRightPanelStore.getState().closeSurface(activeThreadRef, surface.id);
      syncActivePreviewSurface();
    },
    [activeThreadRef, cleanupRightPanelSurfaces, syncActivePreviewSurface],
  );
  const closeOtherRightPanelSurfaces = useCallback(
    (surface: RightPanelSurface) => {
      if (!activeThreadRef) return;
      const surfaces = rightPanelState.surfaces.filter((entry) => entry.id !== surface.id);
      cleanupRightPanelSurfaces(surfaces);
      useRightPanelStore.getState().closeOtherSurfaces(activeThreadRef, surface.id);
      syncActivePreviewSurface();
    },
    [
      activeThreadRef,
      cleanupRightPanelSurfaces,
      rightPanelState.surfaces,
      syncActivePreviewSurface,
    ],
  );
  const closeRightPanelSurfacesToRight = useCallback(
    (surface: RightPanelSurface) => {
      if (!activeThreadRef) return;
      const surfaceIndex = rightPanelState.surfaces.findIndex((entry) => entry.id === surface.id);
      if (surfaceIndex < 0) return;
      const surfaces = rightPanelState.surfaces.slice(surfaceIndex + 1);
      cleanupRightPanelSurfaces(surfaces);
      useRightPanelStore.getState().closeSurfacesToRight(activeThreadRef, surface.id);
      syncActivePreviewSurface();
    },
    [
      activeThreadRef,
      cleanupRightPanelSurfaces,
      rightPanelState.surfaces,
      syncActivePreviewSurface,
    ],
  );
  const closeAllRightPanelSurfaces = useCallback(() => {
    if (!activeThreadRef) return;
    cleanupRightPanelSurfaces(rightPanelState.surfaces);
    useRightPanelStore.getState().closeAllSurfaces(activeThreadRef);
  }, [activeThreadRef, cleanupRightPanelSurfaces, rightPanelState.surfaces]);

  return {
    closeRightPanelSurface,
    closeOtherRightPanelSurfaces,
    closeRightPanelSurfacesToRight,
    closeAllRightPanelSurfaces,
  };
}

export type CloseRightPanelSurfaces = ReturnType<typeof useCloseRightPanelSurfaces>;
