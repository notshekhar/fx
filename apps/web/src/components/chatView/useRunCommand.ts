import type { ModelSelection } from "@loop/contracts";
import { truncate } from "@loop/shared/String";
import { runInThreadTerminal } from "../../loop/terminalRuns";
import { textSnapshot } from "./sentMessages";
import { draftCreation, turnBootstrap } from "./turnBootstrap";
import type { ActiveThreadState } from "./useActiveThread";
import type { ComposerContent } from "./useComposerContent";
import type { ComposerHandles } from "./useComposerHandles";
import type { DraftHero } from "./useDraftHero";
import type { ThreadCheckout } from "./useThreadCheckout";
import type { ThreadErrors } from "./useThreadErrors";
import type { ThreadWorkspace } from "./useThreadWorkspace";
import type { TimelineScroll } from "./useTimelineScroll";
import type { TurnDispatch } from "./useTurnDispatch";

/** Runs a `!cmd` from the composer in a terminal of the thread's, which a draft becomes first. */
export function useRunCommand({
  composer,
  content,
  errors,
  thread,
  dispatch,
  hero,
  scroll,
  checkout,
  workspace,
}: {
  composer: ComposerHandles;
  content: ComposerContent;
  errors: ThreadErrors;
  thread: ActiveThreadState;
  dispatch: TurnDispatch;
  hero: DraftHero;
  scroll: TimelineScroll;
  checkout: ThreadCheckout;
  workspace: ThreadWorkspace;
}) {
  const { activeThread, activeThreadRef, activeThreadKey, activeProject, isLocalDraftThread } = thread;
  const { sendInFlightRef, beginLocalDispatch, resetLocalDispatch } = dispatch;
  const { sendEnvMode, activeThreadBranch, startFromOrigin } = checkout;

  const bootstrapFor = (command: string, modelSelection: ModelSelection) => {
    const inNewWorktree = sendEnvMode === "worktree" && !activeThread?.worktreePath;
    if (inNewWorktree && !activeThreadBranch) {
      throw new Error("Select a base branch before running a command in New worktree mode.");
    }
    return turnBootstrap({
      createThread: draftCreation({ thread, title: truncate(command), modelSelection, branch: activeThreadBranch }),
      worktree:
        inNewWorktree && activeThreadBranch && activeProject
          ? { projectCwd: activeProject.workspaceRoot, baseBranch: activeThreadBranch, startFromOrigin }
          : null,
    });
  };

  /** Shows the thread instead of the new-thread screen while the session is made. */
  const openDraft = async () => {
    if (activeThreadKey) await hero.dockDraftHero(activeThreadKey);
    beginLocalDispatch({ preparingWorktree: sendEnvMode === "worktree" });
  };

  return async (command: string, modelSelection: ModelSelection) => {
    if (!activeThread || !activeThreadRef || !workspace.gitCwd) return;
    const typed = composer.promptRef.current;
    sendInFlightRef.current = true;
    try {
      const bootstrap = isLocalDraftThread ? bootstrapFor(command, modelSelection) : undefined;
      content.clearComposer();
      if (isLocalDraftThread) await openDraft();
      scroll.followSentMessage();
      await runInThreadTerminal({ threadRef: activeThreadRef, command, cwd: workspace.gitCwd, bootstrap });
      errors.setThreadError(activeThread.id, null);
    } catch (error) {
      if (content.isComposerEmpty()) content.restoreComposer(textSnapshot(typed));
      hero.undockDraftHero();
      errors.setThreadError(activeThread.id, error instanceof Error ? error.message : "The command could not be run.");
    } finally {
      sendInFlightRef.current = false;
      if (isLocalDraftThread) resetLocalDispatch();
    }
  };
}

export type RunCommand = ReturnType<typeof useRunCommand>;
