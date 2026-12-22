import { useState, useEffect, useCallback, useMemo } from "react";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { GitBranchIcon } from "lucide-react";
import { useComposerDraftStore } from "../../composerDraftStore";
import {
  branchMismatchKey,
  shouldShowBranchMismatchBanner,
  isBranchMismatchDismissedForSession,
  dismissBranchMismatchForSession,
} from "../ChatView.logic";
import { toastManager, stackedThreadToast } from "../ui/toast";
import type { ComposerBannerStackItem } from "../chat/ComposerBannerStack";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { Button } from "../ui/button";
import type { ChatViewCommands } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ComposerHandles } from "./useComposerHandles";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadWorkspace } from "./useThreadWorkspace";
import type { ThreadCheckout } from "./useThreadCheckout";

function chatActionErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "An error occurred.";
}

/** Notices that the checkout left the thread's branch, and switches it back. */
export function useBranchMismatch({
  commands,
  route,
  composer,
  thread,
  workspace,
  checkout,
}: {
  commands: ChatViewCommands;
  route: ThreadSource;
  composer: ComposerHandles;
  thread: ActiveThreadState;
  workspace: ThreadWorkspace;
  checkout: ThreadCheckout;
}) {
  // Dismissals live in a set outside React, so they are read again on every render.
  "use no memo";
  const { switchGitRef, updateThreadMetadata } = commands;
  const { composerDraftTarget, environmentId } = route;
  const { scheduleComposerFocus } = composer;
  const { activeThread } = thread;
  const { activeProjectCwd, gitStatusQuery } = workspace;
  const { localCheckoutBranchMismatch } = checkout;
  const [isRestoringThreadBranch, setIsRestoringThreadBranch] = useState(false);
  const [branchRestoreConfirmOpen, setBranchRestoreConfirmOpen] = useState(false);
  // Once revealed for a given mismatch, the banner stays mounted until the
  // mismatch changes or resolves, so clearing the draft doesn't flicker it.
  const [revealedBranchMismatchKey, setRevealedBranchMismatchKey] = useState<string | null>(null);
  // Dismissal lives in a module-level set (survives remounts); this tick just
  // forces a re-render so the banner leaves immediately.
  const [, setBranchMismatchDismissTick] = useState(0);
  const composerHasDraftContent = useComposerDraftStore((store) => {
    const draft = store.getComposerDraft(composerDraftTarget);
    return Boolean(
      draft &&
      (draft.prompt.trim().length > 0 ||
        draft.images.length > 0 ||
        draft.elementContexts.length > 0 ||
        draft.previewAnnotations.length > 0 ||
        draft.reviewComments.length > 0),
    );
  });
  const activeBranchMismatchKey = branchMismatchKey(
    activeThread?.id ?? null,
    localCheckoutBranchMismatch,
  );
  const showBranchMismatchBanner = shouldShowBranchMismatchBanner({
    hasMismatch: localCheckoutBranchMismatch !== null,
    isDismissed: isBranchMismatchDismissedForSession(activeBranchMismatchKey),
    composerHasContent: composerHasDraftContent,
    wasShownForCurrentMismatch:
      revealedBranchMismatchKey !== null && revealedBranchMismatchKey === activeBranchMismatchKey,
  });
  useEffect(() => {
    setRevealedBranchMismatchKey((revealed) => {
      if (showBranchMismatchBanner) {
        return activeBranchMismatchKey;
      }
      // Hysteresis is scoped to an uninterrupted mismatch: reset when the
      // mismatch resolves or changes so a recurrence re-gates on intent.
      return revealed !== null && revealed !== activeBranchMismatchKey ? null : revealed;
    });
  }, [activeBranchMismatchKey, showBranchMismatchBanner]);
  const handleSwitchCheckoutToThread = useCallback(async () => {
    if (
      !activeProjectCwd ||
      !activeThread ||
      !localCheckoutBranchMismatch ||
      isRestoringThreadBranch
    ) {
      return;
    }
    setIsRestoringThreadBranch(true);
    const checkoutResult = await switchGitRef({
      environmentId,
      input: {
        cwd: activeProjectCwd,
        refName: localCheckoutBranchMismatch.threadBranch,
      },
    });
    if (checkoutResult._tag === "Failure") {
      setIsRestoringThreadBranch(false);
      if (!isAtomCommandInterrupted(checkoutResult)) {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Failed to switch checkout",
            description: chatActionErrorMessage(squashAtomCommandFailure(checkoutResult)),
          }),
        );
      }
      return;
    }

    const nextBranch = checkoutResult.value.refName ?? localCheckoutBranchMismatch.threadBranch;
    if (nextBranch !== activeThread.branch) {
      const updateResult = await updateThreadMetadata({
        environmentId,
        input: { threadId: activeThread.id, branch: nextBranch, worktreePath: null },
      });
      if (updateResult._tag === "Failure") {
        setIsRestoringThreadBranch(false);
        if (!isAtomCommandInterrupted(updateResult)) {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Checkout switched, but the thread could not be updated",
              description: chatActionErrorMessage(squashAtomCommandFailure(updateResult)),
            }),
          );
        }
        gitStatusQuery.refresh();
        return;
      }
    }
    gitStatusQuery.refresh();
    setIsRestoringThreadBranch(false);
    scheduleComposerFocus();
  }, [
    activeProjectCwd,
    activeThread,
    environmentId,
    gitStatusQuery,
    isRestoringThreadBranch,
    localCheckoutBranchMismatch,
    scheduleComposerFocus,
    switchGitRef,
    updateThreadMetadata,
  ]);
  const handleRestoreThreadBranch = useCallback(() => {
    if (gitStatusQuery.data?.hasWorkingTreeChanges) {
      setBranchRestoreConfirmOpen(true);
      return;
    }
    void handleSwitchCheckoutToThread();
  }, [gitStatusQuery.data?.hasWorkingTreeChanges, handleSwitchCheckoutToThread]);
  const branchMismatchBannerItem = useMemo<ComposerBannerStackItem | null>(() => {
    if (!localCheckoutBranchMismatch || !showBranchMismatchBanner || !activeBranchMismatchKey) {
      return null;
    }
    return {
      id: `branch-mismatch:${activeBranchMismatchKey}`,
      variant: "info",
      icon: <GitBranchIcon />,
      title: (
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="shrink-0 font-normal text-muted-foreground">Branch changed — was</span>
          <Tooltip>
            <TooltipTrigger
              render={
                <code className="min-w-0 truncate font-medium text-foreground">
                  {localCheckoutBranchMismatch.threadBranch}
                </code>
              }
            />
            <TooltipPopup side="top" className="max-w-80">
              This thread last ran on {localCheckoutBranchMismatch.threadBranch}. Sending will
              continue on {localCheckoutBranchMismatch.currentBranch}.
            </TooltipPopup>
          </Tooltip>
        </span>
      ),
      className: "dark:shadow-none",
      actions: (
        <Button
          size="xs"
          variant="ghost"
          disabled={isRestoringThreadBranch}
          onClick={handleRestoreThreadBranch}
        >
          {isRestoringThreadBranch ? "Restoring..." : "Restore branch"}
        </Button>
      ),
      dismissLabel: "Dismiss branch change notice",
      onDismiss: () => {
        dismissBranchMismatchForSession(activeBranchMismatchKey);
        setBranchMismatchDismissTick((tick) => tick + 1);
      },
    };
  }, [
    activeBranchMismatchKey,
    handleRestoreThreadBranch,
    isRestoringThreadBranch,
    localCheckoutBranchMismatch,
    showBranchMismatchBanner,
  ]);
  return {
    branchRestoreConfirmOpen,
    setBranchRestoreConfirmOpen,
    handleSwitchCheckoutToThread,
    branchMismatchBannerItem,
  };
}

export type BranchMismatch = ReturnType<typeof useBranchMismatch>;
