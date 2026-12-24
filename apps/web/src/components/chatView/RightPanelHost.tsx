import type { ComponentProps } from "react";
import { RightPanelSheet } from "../RightPanelSheet";
import { RightPanelTabs } from "../RightPanelTabs";
import { PanelToggle } from "./ChatPanelControls";
import { PerMachine } from "../machines/MachineView";
import { RightPanelContent } from "./RightPanelContent";
import type { ThreadSource } from "./useThreadSource";
import type { ChatPreferences } from "./useChatPreferences";
import type { ThreadPlan } from "./useThreadPlan";
import { isPreviewSupportedInRuntime } from "../../previewStateStore";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { ThreadWorkspace } from "./useThreadWorkspace";
import type { RightPanelSurfaces } from "./useRightPanelSurfaces";
import type { CloseRightPanelSurfaces } from "./useCloseRightPanelSurfaces";
import type { FileSurfaces } from "./useFileSurfaces";

type PanelPlacement = Pick<
  ComponentProps<typeof RightPanelTabs>,
  "mode" | "maximized" | "layoutControls"
>;

/** The right panel: docked beside the chat, or a sheet over it when the window is narrow. */
export function RightPanelHost({
  route,
  prefs,
  thread,
  panel,
  plan,
  workspace,
  surfaces,
  closers,
  files,
}: {
  route: ThreadSource;
  prefs: ChatPreferences;
  thread: ActiveThreadState;
  panel: RightPanelState;
  plan: ThreadPlan;
  workspace: ThreadWorkspace;
  surfaces: RightPanelSurfaces;
  closers: CloseRightPanelSurfaces;
  files: FileSurfaces;
}) {
  const { activeThreadRef, activeProject } = thread;
  const {
    shouldUsePlanSidebarSheet,
    rightPanelMaximized,
    planSidebarOpen,
    rightPanelOpen,
    rightPanelState,
    activeRightPanelSurface,
    activePreviewState,
  } = panel;
  const { closePlanSidebar } = plan;
  const { isGitRepo } = workspace;
  const {
    activateRightPanelSurface,
    createBrowserSurface,
    addDiffSurface,
    addFilesSurface,
    addTerminalSurface,
    addArtifactsSurface,
    addSandboxSurface,
    addDeviceSurface,
    addDatabaseSurface,
    terminalAvailable,
    sandboxAvailable,
    closePreviewPanel,
  } = surfaces;
  const {
    closeRightPanelSurface,
    closeOtherRightPanelSurfaces,
    closeRightPanelSurfacesToRight,
    closeAllRightPanelSurfaces,
  } = closers;
  const { pendingFileSurfaceIds, copyRightPanelFilePath } = files;
  if (!rightPanelOpen || !activeThreadRef) return null;

  const tabs = (placement: PanelPlacement) => (
    <RightPanelTabs
      {...placement}
      surfaces={rightPanelState.surfaces}
      activeSurfaceId={activeRightPanelSurface?.id ?? null}
      pendingSurfaceIds={pendingFileSurfaceIds}
      previewSessions={activePreviewState.sessions}
      onActivate={activateRightPanelSurface}
      onCloseSurface={closeRightPanelSurface}
      onCloseOtherSurfaces={closeOtherRightPanelSurfaces}
      onCloseSurfacesToRight={closeRightPanelSurfacesToRight}
      onCloseAllSurfaces={closeAllRightPanelSurfaces}
      onCopyFilePath={copyRightPanelFilePath}
      onAddBrowser={createBrowserSurface}
      onAddDiff={addDiffSurface}
      onAddFiles={addFilesSurface}
      onAddTerminal={addTerminalSurface}
      onAddArtifacts={addArtifactsSurface}
      onAddSandbox={addSandboxSurface}
      onAddDevice={addDeviceSurface}
      onAddDatabase={addDatabaseSurface}
      browserAvailable={isPreviewSupportedInRuntime()}
      diffAvailable={activeProject !== null && isGitRepo}
      filesAvailable={activeProject !== null}
      terminalAvailable={terminalAvailable}
      sandboxAvailable={sandboxAvailable}
      deviceAvailable={isPreviewSupportedInRuntime()}
    >
      <PerMachine>
        <RightPanelContent
          route={route}
          prefs={prefs}
          thread={thread}
          panel={panel}
          plan={plan}
          workspace={workspace}
          surfaces={surfaces}
          closers={closers}
          files={files}
        />
      </PerMachine>
    </RightPanelTabs>
  );

  if (!shouldUsePlanSidebarSheet) return tabs({ mode: "inline", maximized: rightPanelMaximized });
  return (
    <RightPanelSheet open onClose={planSidebarOpen ? closePlanSidebar : closePreviewPanel}>
      {tabs({
        mode: "sheet",
        layoutControls: (
          <PanelToggle prefs={prefs} thread={thread} panel={panel} surfaces={surfaces} />
        ),
      })}
    </RightPanelSheet>
  );
}
