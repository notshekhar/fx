/** What a draft becomes a thread with: the thread itself, and a worktree when it asked for one. */
import { DEFAULT_MODEL, type ModelSelection } from "@loop/contracts";
import { buildTemporaryWorktreeBranchName } from "@loop/shared/git";
import { createModelSelection } from "@loop/shared/model";
import { randomHex } from "~/lib/utils";
import type { ChatViewCommands } from "./threadActions";
import type { ActiveThreadState } from "./useActiveThread";

type TurnBootstrap = NonNullable<
  Parameters<ChatViewCommands["startThreadTurn"]>[0]["input"]["bootstrap"]
>;

/** What the server sets up before a thread's first turn: the thread, a worktree, or nothing. */
export function turnBootstrap({
  createThread,
  worktree,
}: {
  createThread: TurnBootstrap["createThread"] | null;
  worktree: { projectCwd: string; baseBranch: string; startFromOrigin: boolean } | null;
}): TurnBootstrap | undefined {
  if (!createThread && !worktree) return undefined;
  return {
    ...(createThread ? { createThread } : {}),
    ...(worktree
      ? {
          prepareWorktree: {
            projectCwd: worktree.projectCwd,
            baseBranch: worktree.baseBranch,
            branch: buildTemporaryWorktreeBranchName(randomHex),
            ...(worktree.startFromOrigin ? { startFromOrigin: true } : {}),
          },
          runSetupScript: true,
        }
      : {}),
  };
}

/** The thread a draft becomes; null for one that already exists. */
export function draftCreation({
  thread,
  title,
  modelSelection,
  branch,
}: {
  thread: ActiveThreadState;
  title: string;
  modelSelection: ModelSelection;
  branch: string | null;
}): TurnBootstrap["createThread"] | null {
  const { activeThread, activeProject, isLocalDraftThread, runtimeMode, interactionMode } = thread;
  if (!isLocalDraftThread || !activeThread || !activeProject) return null;
  return {
    projectId: activeProject.id,
    title,
    modelSelection: createModelSelection(
      modelSelection.instanceId,
      modelSelection.model || activeProject.defaultModelSelection?.model || DEFAULT_MODEL,
      modelSelection.options,
    ),
    runtimeMode,
    interactionMode,
    branch,
    worktreePath: activeThread.worktreePath,
    createdAt: activeThread.createdAt,
  };
}
