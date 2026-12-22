import { useState, useCallback, useEffect } from "react";
import { scopeProjectRef } from "@loop/runtime/environment";
import { newDraftId, newThreadId } from "~/lib/utils";
import { PullRequestDialogState } from "../ChatView.logic";
import {
  selectProjectGroupingSettings,
  deriveLogicalProjectKeyFromSettings,
} from "../../logicalProject";
import type { DraftThreadEnvMode } from "../../composerDraftStore";
import { buildDraftThreadRouteParams } from "../../threadRoutes";
import { DEFAULT_RUNTIME_MODE, DEFAULT_INTERACTION_MODE } from "../../types";
import type { ComposerDraftActions } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ChatPreferences } from "./useChatPreferences";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadNavigation } from "./useThreadNavigation";

/** Checks a pull request out into this draft, or into the draft its project already has. */
export function usePullRequestCheckout({
  drafts,
  route,
  prefs,
  thread,
  navigation,
}: {
  drafts: ComposerDraftActions;
  route: ThreadSource;
  prefs: ChatPreferences;
  thread: ActiveThreadState;
  navigation: ThreadNavigation;
}) {
  const {
    getDraftSessionByLogicalProjectKey,
    setDraftThreadContext,
    setLogicalProjectDraftThreadId,
    getDraftSession,
  } = drafts;
  const { routeKind, draftId } = route;
  const { settings } = prefs;
  const { canCheckoutPullRequestIntoThread, activeProject, isServerThread, activeThread } = thread;
  const { navigate } = navigation;
  const [pullRequestDialogState, setPullRequestDialogState] =
    useState<PullRequestDialogState | null>(null);
  const projectGroupingSettings = selectProjectGroupingSettings(settings);

  const openPullRequestDialog = useCallback(
    (reference?: string) => {
      if (!canCheckoutPullRequestIntoThread) {
        return;
      }
      setPullRequestDialogState({
        initialReference: reference ?? null,
        key: Date.now(),
      });
    },
    [canCheckoutPullRequestIntoThread],
  );

  const closePullRequestDialog = useCallback(() => {
    setPullRequestDialogState(null);
  }, []);

  const openOrReuseProjectDraftThread = useCallback(
    async (input: { branch: string; worktreePath: string | null; envMode: DraftThreadEnvMode }) => {
      if (!activeProject) {
        throw new Error("No active project is available for this pull request.");
      }
      const activeProjectRef = scopeProjectRef(activeProject.environmentId, activeProject.id);
      const logicalProjectKey = deriveLogicalProjectKeyFromSettings(
        activeProject,
        projectGroupingSettings,
      );
      const storedDraftSession = getDraftSessionByLogicalProjectKey(logicalProjectKey);
      if (storedDraftSession) {
        setDraftThreadContext(storedDraftSession.draftId, input);
        setLogicalProjectDraftThreadId(
          logicalProjectKey,
          activeProjectRef,
          storedDraftSession.draftId,
          {
            threadId: storedDraftSession.threadId,
            ...input,
          },
        );
        if (routeKind !== "draft" || draftId !== storedDraftSession.draftId) {
          await navigate({
            to: "/draft/$draftId",
            params: buildDraftThreadRouteParams(storedDraftSession.draftId),
          });
        }
        return storedDraftSession.threadId;
      }

      const activeDraftSession = routeKind === "draft" && draftId ? getDraftSession(draftId) : null;
      if (
        !isServerThread &&
        activeDraftSession?.logicalProjectKey === logicalProjectKey &&
        draftId
      ) {
        setDraftThreadContext(draftId, input);
        setLogicalProjectDraftThreadId(logicalProjectKey, activeProjectRef, draftId, {
          threadId: activeDraftSession.threadId,
          createdAt: activeDraftSession.createdAt,
          runtimeMode: activeDraftSession.runtimeMode,
          interactionMode: activeDraftSession.interactionMode,
          ...input,
        });
        return activeDraftSession.threadId;
      }

      const nextDraftId = newDraftId();
      const nextThreadId = newThreadId();
      setLogicalProjectDraftThreadId(logicalProjectKey, activeProjectRef, nextDraftId, {
        threadId: nextThreadId,
        createdAt: new Date().toISOString(),
        runtimeMode: DEFAULT_RUNTIME_MODE,
        interactionMode: DEFAULT_INTERACTION_MODE,
        ...input,
      });
      await navigate({
        to: "/draft/$draftId",
        params: buildDraftThreadRouteParams(nextDraftId),
      });
      return nextThreadId;
    },
    [
      activeProject,
      draftId,
      getDraftSession,
      getDraftSessionByLogicalProjectKey,
      isServerThread,
      navigate,
      projectGroupingSettings,
      routeKind,
      setDraftThreadContext,
      setLogicalProjectDraftThreadId,
    ],
  );

  const handlePreparedPullRequestThread = useCallback(
    async (input: { branch: string; worktreePath: string | null }) => {
      await openOrReuseProjectDraftThread({
        branch: input.branch,
        worktreePath: input.worktreePath,
        envMode: input.worktreePath ? "worktree" : "local",
      });
    },
    [openOrReuseProjectDraftThread],
  );

  useEffect(() => {
    setPullRequestDialogState(null);
  }, [activeThread?.id]);

  return {
    pullRequestDialogState,
    openPullRequestDialog,
    closePullRequestDialog,
    handlePreparedPullRequestThread,
  };
}

export type PullRequestCheckout = ReturnType<typeof usePullRequestCheckout>;
