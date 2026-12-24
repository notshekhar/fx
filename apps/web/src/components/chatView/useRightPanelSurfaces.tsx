import { useCallback, useMemo, useEffect } from "react";
import { useRightPanelStore, type RightPanelSurface } from "../../rightPanelStore";
import { addBrowserSurface } from "../preview/addBrowserSurface";
import { useAgentDeviceFollow } from "../device/useAgentDeviceFollow";
import { isScriptSandboxAvailable, openScriptSandbox } from "../../sandbox/scriptSandbox";
import { useThreadTerminals } from "../../terminal/useThreadTerminals";
import { ProjectScriptsControl } from "../chat/ProjectScriptsControl";
import { isPreviewSupportedInRuntime, setActivePreviewTab } from "../../previewStateStore";
import { subscribePreviewAction } from "../preview/previewActionBus";
import type { SurfaceOpeners } from "../RightPanelSurfaceChoices";
import type { ChatViewCommands } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { ThreadPlan } from "./useThreadPlan";
import type { ThreadWorkspace } from "./useThreadWorkspace";

/** Opens, activates and toggles the right panel's tabs. */
export function useRightPanelSurfaces({
  commands,
  route,
  thread,
  panel,
  plan,
  workspace,
  onDiffPanelOpen,
}: {
  commands: ChatViewCommands;
  route: ThreadSource;
  thread: ActiveThreadState;
  panel: RightPanelState;
  plan: ThreadPlan;
  workspace: ThreadWorkspace;
  onDiffPanelOpen: (() => void) | undefined;
}) {
  const { openPreview } = commands;
  const { routeThreadKey } = route;
  const { activeProject, activeThreadRef } = thread;
  const {
    diffOpen,
    planSidebarOpen,
    previewPanelOpen,
    activePreviewState,
    setMaximizedRightPanelThreadKey,
    rightPanelOpen,
    shouldUsePlanSidebarSheet,
  } = panel;
  const { dismissPlanSidebarForCurrentTurn, planSidebarDismissedForTurnRef, closePlanSidebar } =
    plan;
  const { isGitRepo, gitCwd } = workspace;
  // A project is enough — see `addDiffSurface`. Turn diffs still need a
  // server thread, but the working tree is reviewable before the first
  // message.
  const onToggleDiff = useCallback(() => {
    if (!activeProject) {
      return;
    }
    if (!diffOpen) {
      onDiffPanelOpen?.();
    }
    if (activeThreadRef) {
      useRightPanelStore.getState().toggle(activeThreadRef, "diff");
    }
  }, [activeProject, activeThreadRef, diffOpen, onDiffPanelOpen]);
  const createBrowserSurface = useCallback(() => {
    if (!activeThreadRef) return;
    void addBrowserSurface({ threadRef: activeThreadRef, openPreview });
  }, [activeThreadRef, openPreview]);
  // Matches `diffAvailable` below. A thread that has not been sent yet still
  // belongs to a folder, and its working tree is reviewable — the panel falls
  // back to the draft's project for the cwd (see DiffPanel). Keeping the old
  // `isServerThread` test here left the tile enabled and inert.
  const addDiffSurface = useCallback(() => {
    if (!activeThreadRef || !activeProject || !isGitRepo) return;
    if (planSidebarOpen) {
      dismissPlanSidebarForCurrentTurn();
    }
    useRightPanelStore.getState().open(activeThreadRef, "diff");
    onDiffPanelOpen?.();
  }, [
    activeProject,
    activeThreadRef,
    dismissPlanSidebarForCurrentTurn,
    isGitRepo,
    onDiffPanelOpen,
    planSidebarOpen,
  ]);
  const addFilesSurface = useCallback(() => {
    if (!activeThreadRef || !activeProject) return;
    useRightPanelStore.getState().open(activeThreadRef, "files");
  }, [activeProject, activeThreadRef]);
  const addArtifactsSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useRightPanelStore.getState().open(activeThreadRef, "artifacts");
  }, [activeThreadRef]);
  const addDeviceSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useRightPanelStore.getState().open(activeThreadRef, "device");
  }, [activeThreadRef]);
  const addDatabaseSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useRightPanelStore.getState().open(activeThreadRef, "database");
  }, [activeThreadRef]);
  const addApiSurface = useCallback(() => {
    if (!activeThreadRef || !activeProject) return;
    useRightPanelStore.getState().open(activeThreadRef, "api");
  }, [activeProject, activeThreadRef]);
  useAgentDeviceFollow(activeThreadRef);
  const addSandboxSurface = useCallback(() => {
    if (!activeThreadRef) return;
    openScriptSandbox(activeThreadRef);
  }, [activeThreadRef]);
  const {
    available: terminalAvailable,
    openTerminal: addTerminalSurface,
    toggleTerminal,
    focusTerminal,
    closeShell,
    closeTerminalSessions,
  } = useThreadTerminals({ threadRef: activeThreadRef, cwd: gitCwd });
  // Memoized so ChatHeader (memo) is not re-rendered by every ChatView render.
  const projectScriptsControl = useMemo(
    () => <ProjectScriptsControl threadRef={activeThreadRef} cwd={gitCwd} />,
    [activeThreadRef, gitCwd],
  );
  const openFileSurface = useCallback(
    (relativePath: string) => {
      if (!activeThreadRef || !activeProject) return;
      useRightPanelStore.getState().openFile(activeThreadRef, relativePath);
    },
    [activeProject, activeThreadRef],
  );
  const togglePreviewPanel = useCallback(() => {
    if (!activeThreadRef || !isPreviewSupportedInRuntime()) return;
    if (previewPanelOpen) {
      useRightPanelStore.getState().close(activeThreadRef);
      return;
    }
    const activeTabId = activePreviewState.activeTabId;
    if (activeTabId) {
      useRightPanelStore.getState().openBrowser(activeThreadRef, activeTabId);
    } else {
      createBrowserSurface();
    }
  }, [activePreviewState.activeTabId, activeThreadRef, createBrowserSurface, previewPanelOpen]);
  const closePreviewPanel = useCallback(() => {
    if (activeThreadRef) {
      setMaximizedRightPanelThreadKey(null);
      useRightPanelStore.getState().close(activeThreadRef);
    }
  }, [activeThreadRef, setMaximizedRightPanelThreadKey]);
  const activateRightPanelSurface = useCallback(
    (surface: RightPanelSurface) => {
      if (!activeThreadRef) return;
      if (surface.kind === "plan") {
        planSidebarDismissedForTurnRef.current = null;
      } else if (planSidebarOpen) {
        dismissPlanSidebarForCurrentTurn();
      }
      useRightPanelStore.getState().activateSurface(activeThreadRef, surface.id);
      if (surface.kind === "preview" && surface.resourceId) {
        setActivePreviewTab(activeThreadRef, surface.resourceId);
      }
      if (surface.kind === "terminal") {
        focusTerminal(surface.resourceId);
      }
      if (surface.kind === "diff" && !diffOpen) {
        onDiffPanelOpen?.();
      }
    },
    [
      planSidebarDismissedForTurnRef,
      activeThreadRef,
      diffOpen,
      dismissPlanSidebarForCurrentTurn,
      focusTerminal,
      onDiffPanelOpen,
      planSidebarOpen,
    ],
  );
  const toggleRightPanel = useCallback(() => {
    if (!activeThreadRef) return;
    if (rightPanelOpen) {
      if (planSidebarOpen) {
        closePlanSidebar();
      } else {
        closePreviewPanel();
      }
      return;
    }
    useRightPanelStore.getState().toggleVisibility(activeThreadRef);
  }, [activeThreadRef, closePlanSidebar, closePreviewPanel, planSidebarOpen, rightPanelOpen]);
  const toggleRightPanelMaximized = useCallback(() => {
    if (!activeThreadRef || shouldUsePlanSidebarSheet) return;
    // A closed panel opens at full width, whatever it was when it closed.
    if (!rightPanelOpen) useRightPanelStore.getState().show(activeThreadRef);
    setMaximizedRightPanelThreadKey((threadKey) =>
      rightPanelOpen && threadKey === routeThreadKey ? null : routeThreadKey,
    );
  }, [activeThreadRef, rightPanelOpen, routeThreadKey, setMaximizedRightPanelThreadKey, shouldUsePlanSidebarSheet]);
  useEffect(
    () =>
      subscribePreviewAction((action) => {
        if (action === "toggle-panel") togglePreviewPanel();
      }),
    [togglePreviewPanel],
  );

  // Null where there is nothing to open it on.
  const openers: SurfaceOpeners = {
    browser: isPreviewSupportedInRuntime() ? createBrowserSurface : null,
    files: activeProject ? addFilesSurface : null,
    terminal: terminalAvailable ? addTerminalSurface : null,
    diff: activeProject && isGitRepo ? addDiffSurface : null,
    artifacts: addArtifactsSurface,
    sandbox: isScriptSandboxAvailable() ? addSandboxSurface : null,
    device: isPreviewSupportedInRuntime() ? addDeviceSurface : null,
    database: addDatabaseSurface,
    api: activeProject ? addApiSurface : null,
  };

  return {
    openers,
    onToggleDiff,
    toggleTerminal,
    closeShell,
    closeTerminalSessions,
    projectScriptsControl,
    openFileSurface,
    activateRightPanelSurface,
    toggleRightPanel,
    closePreviewPanel,
    toggleRightPanelMaximized,
  };
}

export type RightPanelSurfaces = ReturnType<typeof useRightPanelSurfaces>;
