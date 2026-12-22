import { vcsEnvironment } from "../../state/vcs";
import { useEnvironmentQuery } from "../../state/query";
import type { SidebarThreadSummary } from "../../types";
import { resolveLocalCheckoutBranchMismatch } from "../BranchToolbar.logic";
import { getTriggerDisplayModelLabel } from "../chat/providerIconUtils";
import type { ProviderInstanceEntry } from "../../providerInstances";

/** What a thread's row and hover card say beyond the thread itself: git state and model. */
export function useThreadDetails(input: {
  thread: SidebarThreadSummary;
  projectCwd: string | null;
  providerEntryByInstanceId: ReadonlyMap<string, ProviderInstanceEntry>;
}) {
  const { thread } = input;
  const gitCwd = thread.worktreePath ?? input.projectCwd;
  const gitStatus = useEnvironmentQuery(
    (thread.branch != null || thread.worktreePath !== null) && gitCwd !== null
      ? vcsEnvironment.status({
          environmentId: thread.environmentId,
          input: { cwd: gitCwd },
        })
      : null,
  );
  const branchMismatch = resolveLocalCheckoutBranchMismatch({
    effectiveEnvMode: thread.worktreePath === null ? "local" : "worktree",
    activeWorktreePath: thread.worktreePath,
    activeThreadBranch: thread.branch,
    currentGitBranch: gitStatus.data?.refName ?? null,
  });
  const modelInstanceId = thread.session?.providerInstanceId ?? thread.modelSelection.instanceId;
  const providerEntry = input.providerEntryByInstanceId.get(modelInstanceId) ?? null;
  const driverKind = providerEntry?.driverKind ?? null;
  const selectedModel = providerEntry?.models.find(
    (model) => model.slug === thread.modelSelection.model,
  );
  const modelLabel = selectedModel
    ? getTriggerDisplayModelLabel(selectedModel)
    : thread.modelSelection.model;
  return { gitStatus: gitStatus.data, branchMismatch, modelInstanceId, driverKind, modelLabel };
}

export type ThreadDetails = ReturnType<typeof useThreadDetails>;
