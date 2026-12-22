import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { scopeProjectRef } from "@loop/runtime/environment";
import type { LocalApi, ScopedThreadRef } from "@loop/contracts";
import { useCallback } from "react";
import { settlePromise, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { useClientSettings } from "../../hooks/useSettings";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { threadProjectKey } from "./threadKeys";
import { showCommandFailure, showErrorToast } from "./sidebarToasts";
import type { LiveSidebarRef } from "./useLiveSidebar";
import type { ThreadActions } from "./useParkThreads";
import type { ThreadCopy } from "./useThreadCopy";
import { mayDeleteThreads } from "./confirmThreadDelete";

/** The thread menu's own commands; settling and snoozing live in useParkThreads. */
export function useThreadMenuActions(
  liveRef: LiveSidebarRef,
  projectCwdByKey: ReadonlyMap<string, string>,
  copy: ThreadCopy,
  { archiveThread, deleteThread }: ThreadActions,
) {
  const { copyBranchToClipboard, copyPathToClipboard } = copy;
  const updateThreadMetadata = useAtomCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const confirmThreadDelete = useClientSettings((s) => s.confirmThreadDelete);

  const newThreadOnBranch = useCallback(
    async (thread: EnvironmentThreadShell) => {
      // Explicit branch carry-over: reuse the thread's worktree when it
      // has one, otherwise its branch on the local checkout.
      const result = await settlePromise(() =>
        liveRef.current.handleNewThread(scopeProjectRef(thread.environmentId, thread.projectId), {
          branch: thread.branch,
          worktreePath: thread.worktreePath,
          envMode: thread.worktreePath ? "worktree" : "local",
          startFromOrigin: false,
        }),
      );
      if (result._tag === "Failure") {
        showErrorToast("Could not create thread", squashAtomCommandFailure(result));
      }
    },
    [liveRef],
  );

  const regenerateTitle = useCallback(
    async (thread: EnvironmentThreadShell) => {
      if (thread.titleRegeneration != null) return;
      const result = await updateThreadMetadata({
        environmentId: thread.environmentId,
        input: { threadId: thread.id, regenerateTitle: true },
      });
      if (result._tag === "Failure") {
        showCommandFailure("Failed to regenerate thread title", result);
      }
    },
    [updateThreadMetadata],
  );

  const archive = useCallback(
    async (threadRef: ScopedThreadRef) => {
      // No confirmation: nothing is destroyed and Settings → Archive
      // puts it straight back, so a prompt would only be in the way.
      const result = await archiveThread(threadRef);
      if (result._tag === "Failure") showCommandFailure("Failed to archive thread", result);
    },
    [archiveThread],
  );

  const copyPath = useCallback(
    (thread: EnvironmentThreadShell) => {
      const threadWorkspacePath =
        thread.worktreePath ?? projectCwdByKey.get(threadProjectKey(thread)) ?? null;
      if (!threadWorkspacePath) {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Path unavailable",
            description: "This thread does not have a workspace path to copy.",
          }),
        );
        return;
      }
      copyPathToClipboard(threadWorkspacePath, { path: threadWorkspacePath });
    },
    [copyPathToClipboard, projectCwdByKey],
  );
  const copyBranch = useCallback(
    (thread: EnvironmentThreadShell) => {
      if (thread.branch) copyBranchToClipboard(thread.branch, { branch: thread.branch });
    },
    [copyBranchToClipboard],
  );

  const remove = useCallback(
    async (api: LocalApi, threadRef: ScopedThreadRef, title: string) => {
      const mayDelete = await mayDeleteThreads(api, confirmThreadDelete, [
        `Delete thread "${title}"?`,
        "This permanently clears conversation history for this thread.",
      ]);
      if (!mayDelete) return;
      const result = await deleteThread(threadRef);
      if (result._tag === "Failure") showCommandFailure("Failed to delete thread", result);
    },
    [confirmThreadDelete, deleteThread],
  );

  return { newThreadOnBranch, regenerateTitle, archive, copyPath, copyBranch, remove };
}
