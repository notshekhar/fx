import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { scopeThreadRef } from "@loop/runtime/environment";
import type { ThreadId } from "@loop/contracts";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { startNewThreadForProject, waitForThreadInShell } from "../ChatView.logic";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useSessionBranches } from "../../loop/useSessionBranches";
import type { ComposerDraftActions } from "./threadActions";
import type { ActiveThreadState } from "./useActiveThread";

/** Session branches, and the ways from this thread to another one. */
export function useThreadNavigation({
  drafts,
  thread,
}: {
  drafts: ComposerDraftActions;
  thread: ActiveThreadState;
}) {
  const { setComposerDraftPrompt } = drafts;
  const { activeProjectRef, activeThread, activeLoopSessionId, activeProject, phase } = thread;
  const handleNewThread = useNewThreadHandler();
  const navigate = useNavigate();
  const handleNewThreadInActiveProject = useCallback(() => {
    startNewThreadForProject(activeProjectRef, handleNewThread);
  }, [activeProjectRef, handleNewThread]);
  /**
   * Open a loop session the app did not create — a fork off the session tree.
   *
   * A forked session is one of loop's own, so its id IS the thread id (only
   * app-created threads carry a client uuid), and it opens on the same
   * environment as the thread it was forked from. Forking "before" a prompt
   * hands the prompt back, which goes into the new thread's composer — that is
   * the whole point of `/fork`: ask the same question differently.
   */
  const openLoopSession = useCallback(
    async (loopSessionId: string, prompt?: string) => {
      if (!activeThread) return;
      const forkedRef = scopeThreadRef(activeThread.environmentId, loopSessionId as ThreadId);
      if (prompt) setComposerDraftPrompt(forkedRef, prompt);
      // Wait for the shell to actually carry the thread before routing to it.
      // `resolveThreadRouteRenderState` renders **missing** for a thread with
      // no shell entry and no detail, and a fresh fork is exactly that for the
      // moment between loop creating it and the rebuilt snapshot arriving —
      // so navigating straight away lands on "thread not found".
      await waitForThreadInShell(forkedRef);
      void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(forkedRef) });
    },
    [activeThread, navigate, setComposerDraftPrompt],
  );
  const sessionBranches = useSessionBranches(
    activeLoopSessionId,
    activeProject?.workspaceRoot,
    phase === "running",
  );
  return { navigate, handleNewThreadInActiveProject, openLoopSession, sessionBranches };
}

export type ThreadNavigation = ReturnType<typeof useThreadNavigation>;
