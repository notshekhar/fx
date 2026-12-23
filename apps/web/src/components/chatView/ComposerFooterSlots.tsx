import { createPortal } from "react-dom";
import { RunOnPicker } from "../machines/RunOnPicker";
import { FooterProject } from "../chat/FooterProject";
import { BranchToolbar } from "../BranchToolbar";
import type { Thread } from "../../types";
import type { ThreadSource } from "./useThreadSource";
import type { ComposerHandles } from "./useComposerHandles";
import type { ComposerOverlayState } from "./useComposerOverlay";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadWorkspace } from "./useThreadWorkspace";
import type { PullRequestCheckout } from "./usePullRequestCheckout";
import type { ThreadCheckout } from "./useThreadCheckout";

/**
 * The footer's left end: the machine, the project, then checkout and branch,
 * then background shells (see ChatComposer's onToolbarSlotChange).
 */
export function ComposerFooterSlots({
  route,
  composer,
  overlay,
  thread,
  workspace,
  pullRequest,
  checkout,
  activeThread,
}: {
  route: ThreadSource;
  composer: ComposerHandles;
  overlay: ComposerOverlayState;
  thread: ActiveThreadState;
  workspace: ThreadWorkspace;
  pullRequest: PullRequestCheckout;
  checkout: ThreadCheckout;
  activeThread: Thread;
}) {
  const { draftId, routeKind } = route;
  const { scheduleComposerFocus } = composer;
  const { composerToolbarSlot } = overlay;
  const { envLocked, activeProject, activeLoopSessionId, canCheckoutPullRequestIntoThread, phase } = thread;
  const { showComposerContextStrip } = workspace;
  const { openPullRequestDialog } = pullRequest;
  const {
    onEnvModeChange,
    startFromOrigin,
    onStartFromOriginChange,
    canOverrideServerThreadEnvMode,
    envMode,
    activeThreadBranch,
    setPendingServerThreadBranch,
  } = checkout;
  if (!composerToolbarSlot) return null;

  return (
    <>
      {createPortal(
        <RunOnPicker
          environmentId={activeThread.environmentId}
          draftId={envLocked ? null : draftId}
          thread={
            envLocked && activeLoopSessionId
              ? { environmentId: activeThread.environmentId, threadId: activeThread.id, sessionId: activeLoopSessionId, running: phase === "running" }
              : null
          }
          cwd={activeProject?.workspaceRoot ?? null}
        />,
        composerToolbarSlot,
      )}
      {createPortal(
        <FooterProject title={activeProject?.title} cwd={activeProject?.workspaceRoot ?? null} />,
        composerToolbarSlot,
      )}
      {showComposerContextStrip
        ? createPortal(
            <BranchToolbar
              environmentId={activeThread.environmentId}
              threadId={activeThread.id}
              {...(routeKind === "draft" && draftId ? { draftId } : {})}
              onEnvModeChange={onEnvModeChange}
              startFromOrigin={startFromOrigin}
              onStartFromOriginChange={onStartFromOriginChange}
              {...(canOverrideServerThreadEnvMode ? { effectiveEnvModeOverride: envMode } : {})}
              {...(canOverrideServerThreadEnvMode
                ? {
                    activeThreadBranchOverride: activeThreadBranch,
                    onActiveThreadBranchOverrideChange: setPendingServerThreadBranch,
                  }
                : {})}
              envLocked={envLocked}
              onComposerFocusRequest={scheduleComposerFocus}
              {...(canCheckoutPullRequestIntoThread
                ? { onCheckoutPullRequestRequest: openPullRequestDialog }
                : {})}
            />,
            composerToolbarSlot,
          )
        : null}
    </>
  );
}
