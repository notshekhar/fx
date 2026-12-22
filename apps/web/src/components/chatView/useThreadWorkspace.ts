import { useEnvironmentQuery } from "../../state/query";
import { vcsEnvironment } from "../../state/vcs";
import type { ThreadSource } from "./useThreadSource";
import type { ActiveThreadState } from "./useActiveThread";

/** The folder the thread works in and its git status. */
export function useThreadWorkspace({
  route,
  thread,
}: {
  route: ThreadSource;
  thread: ActiveThreadState;
}) {
  const { environmentId } = route;
  const { activeProject, activeThread } = thread;

  const gitCwd = activeProject ? (activeThread?.worktreePath ?? activeProject.workspaceRoot) : null;
  const gitStatusCwd = activeThread?.worktreePath ?? gitCwd;
  const gitStatusQuery = useEnvironmentQuery(
    gitStatusCwd === null
      ? null
      : vcsEnvironment.status({
          environmentId,
          input: { cwd: gitStatusCwd },
        }),
  );
  const activeProjectCwd = activeProject?.workspaceRoot ?? null;
  const activeThreadWorktreePath = activeThread?.worktreePath ?? null;
  const activeWorkspaceRoot = activeThreadWorktreePath ?? activeProjectCwd ?? undefined;
  // Default true while loading to avoid toolbar flicker.
  const isGitRepo = gitStatusQuery.data?.isRepo ?? true;
  const showComposerContextStrip = isGitRepo && activeProject !== null;
  const initialDiffPanelGitScope: "unstaged" | "branch" =
    gitStatusQuery.data?.hasWorkingTreeChanges === true ? "unstaged" : "branch";
  const diffPanelGitStatusResolutionKey = gitStatusQuery.data ? "resolved" : "pending";

  return {
    gitCwd,
    gitStatusQuery,
    activeProjectCwd,
    activeThreadWorktreePath,
    activeWorkspaceRoot,
    isGitRepo,
    showComposerContextStrip,
    initialDiffPanelGitScope,
    diffPanelGitStatusResolutionKey,
  };
}

export type ThreadWorkspace = ReturnType<typeof useThreadWorkspace>;
