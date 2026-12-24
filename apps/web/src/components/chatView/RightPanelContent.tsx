import { useMemo, Suspense, lazy } from "react";
import { getConfiguredPreviewUrls } from "../preview/previewEmptyStateLogic";
import PlanSidebar from "../PlanSidebar";
import { TerminalPanel } from "../../terminal/TerminalPanel";
import { ArtifactsListPanel, ArtifactPanel } from "../loop/ArtifactPanel";
import { ScriptSandboxPanel } from "../sandbox/ScriptSandboxPanel";
import { DevicePanel } from "../device/DevicePanel";
import { Centered } from "../workbench/Centered";
import type { ThreadSource } from "./useThreadSource";
import type { ChatPreferences } from "./useChatPreferences";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { ThreadPlan } from "./useThreadPlan";
import type { ThreadWorkspace } from "./useThreadWorkspace";
import type { RightPanelSurfaces } from "./useRightPanelSurfaces";
import type { CloseRightPanelSurfaces } from "./useCloseRightPanelSurfaces";
import type { FileSurfaces } from "./useFileSurfaces";

const PreviewPanel = lazy(() =>
  import("../preview/PreviewPanel").then((module) => ({ default: module.PreviewPanel })),
);
const DiffPanel = lazy(() => import("../DiffPanel"));
const DatabasePanel = lazy(() =>
  import("../database/DatabasePanel").then((module) => ({ default: module.DatabasePanel })),
);
const ApiPanel = lazy(() => import("../api/ApiPanel").then((module) => ({ default: module.ApiPanel })));
const FilePreviewPanel = lazy(() => import("../files/FilePreviewPanel"));

/** The body of the right panel's active tab. */
export function RightPanelContent({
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
  const { composerDraftTarget, environmentId } = route;
  const { timestampFormat, keybindings, availableEditors } = prefs;
  const { activeProject, activeThreadRef, activeThreadKey } = thread;
  const { activeRightPanelSurface, activeFileSurface } = panel;
  const { activePlan, sidebarProposedPlan, planSidebarLabel } = plan;
  const {
    diffPanelGitStatusResolutionKey,
    initialDiffPanelGitScope,
    gitCwd,
    activeWorkspaceRoot,
    activeThreadWorktreePath,
  } = workspace;
  const { openFileSurface, closeShell } = surfaces;
  const { closeRightPanelSurface } = closers;
  const { handleFilePendingChange } = files;
  const configuredPreviewUrls = useMemo(
    () => getConfiguredPreviewUrls(activeProject?.scripts),
    [activeProject?.scripts],
  );

  return activeThreadRef ? (
    activeRightPanelSurface?.kind === "preview" ? (
      <Suspense fallback={null}>
        <PreviewPanel
          mode="embedded"
          threadRef={activeThreadRef}
          tabId={activeRightPanelSurface.resourceId}
          configuredUrls={configuredPreviewUrls}
          visible
        />
      </Suspense>
    ) : activeRightPanelSurface?.kind === "diff" ? (
      <Suspense fallback={null}>
        <DiffPanel
          key={`${activeThreadKey}:${activeRightPanelSurface.id}:${diffPanelGitStatusResolutionKey}`}
          mode="embedded"
          composerDraftTarget={composerDraftTarget}
          initialGitScope={initialDiffPanelGitScope}
        />
      </Suspense>
    ) : activeRightPanelSurface?.kind === "plan" ? (
      <PlanSidebar
        activePlan={activePlan}
        activeProposedPlan={sidebarProposedPlan}
        label={planSidebarLabel}
        environmentId={environmentId}
        threadRef={activeThreadRef}
        markdownCwd={gitCwd ?? undefined}
        workspaceRoot={activeWorkspaceRoot}
        timestampFormat={timestampFormat}
        mode="embedded"
      />
    ) : (activeRightPanelSurface?.kind === "files" || activeRightPanelSurface?.kind === "file") &&
      activeProject &&
      activeWorkspaceRoot ? (
      <Suspense fallback={null}>
        <FilePreviewPanel
          key={`${activeProject.environmentId}:${activeWorkspaceRoot}`}
          environmentId={activeProject.environmentId}
          cwd={activeWorkspaceRoot}
          projectName={activeProject.title}
          threadRef={activeThreadRef}
          composerDraftTarget={composerDraftTarget}
          keybindings={keybindings}
          availableEditors={availableEditors}
          relativePath={
            activeRightPanelSurface.kind === "file" ? activeRightPanelSurface.relativePath : null
          }
          revealLine={activeFileSurface?.revealLine ?? null}
          revealRequestId={activeFileSurface?.revealRequestId ?? 0}
          onOpenFile={openFileSurface}
          onPendingChange={handleFilePendingChange}
        />
      </Suspense>
    ) : activeRightPanelSurface?.kind === "terminal" && gitCwd ? (
      <TerminalPanel
        key={activeRightPanelSurface.id}
        threadRef={activeThreadRef}
        tabId={activeRightPanelSurface.resourceId}
        cwd={gitCwd}
        worktreePath={activeThreadWorktreePath}
        keybindings={keybindings}
        closeShell={closeShell}
        onEmpty={() => closeRightPanelSurface(activeRightPanelSurface)}
      />
    ) : activeRightPanelSurface?.kind === "artifacts" ? (
      <ArtifactsListPanel cwd={gitCwd} threadRef={activeThreadRef} />
    ) : activeRightPanelSurface?.kind === "artifact" ? (
      <ArtifactPanel
        key={activeRightPanelSurface.id}
        surface={activeRightPanelSurface}
        threadRef={activeThreadRef}
      />
    ) : activeRightPanelSurface?.kind === "sandbox" ? (
      <ScriptSandboxPanel
        key={activeRightPanelSurface.id}
        sandboxId={activeRightPanelSurface.resourceId}
        cwd={gitCwd}
      />
    ) : activeRightPanelSurface?.kind === "device" ? (
      <DevicePanel />
    ) : activeRightPanelSurface?.kind === "database" ? (
      <Suspense fallback={null}>
        <DatabasePanel />
      </Suspense>
    ) : activeRightPanelSurface?.kind === "api" ? (
      activeProject ? (
        <Suspense fallback={null}>
          <ApiPanel key={activeProject.workspaceRoot} project={activeProject.workspaceRoot} />
        </Suspense>
      ) : (
        <Centered>Choose a project to see its API collections.</Centered>
      )
    ) : null
  ) : null;
}
