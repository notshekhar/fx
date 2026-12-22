import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { scopeProjectRef } from "@loop/runtime/environment";
import { useCallback, useRef } from "react";
import { useRouter } from "@tanstack/react-router";
import { settlePromise } from "@loop/runtime/state/runtime";
import { readLocalApi } from "../../localApi";
import type {
  SidebarProjectGroupMember,
  SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { shouldNavigateAfterProjectRemoval } from "../Sidebar.logic";
import { useComposerDraftStore } from "../../composerDraftStore";
import { threadProjectKey } from "./threadKeys";
import { showCommandFailure } from "./sidebarToasts";
import { useSidebarRoute } from "./useSidebarRoute";

/** What the user is told before entries of a project are removed. */
function projectRemovalMessage(
  projectGroup: SidebarProjectSnapshot,
  members: readonly SidebarProjectGroupMember[],
  threadCount: number,
): string {
  const isWholeGroup = members.length === projectGroup.memberProjects.length;
  const singleMember = members.length === 1 ? members[0]! : null;
  const targetLabel = singleMember?.title ?? projectGroup.displayName;
  const targetLines = singleMember
    ? [
        `Path: ${singleMember.workspaceRoot}`,
        ...(singleMember.environmentLabel ? [`Environment: ${singleMember.environmentLabel}`] : []),
      ]
    : [`This removes ${members.length} grouped project entries.`];
  const scopeLine = isWholeGroup
    ? "This removes only the project entries, not the files on disk."
    : "Other entries in this grouped project are unaffected.";
  if (threadCount === 0) {
    return [`Remove project "${targetLabel}"?`, ...targetLines, scopeLine].join("\n");
  }
  return [
    `Remove project "${targetLabel}" and delete its ${threadCount} thread${threadCount === 1 ? "" : "s"}?`,
    ...targetLines,
    "This permanently clears conversation history for those threads.",
    scopeLine,
    "This action cannot be undone.",
  ].join("\n");
}

/** Removes some or all entries of a grouped project, with their threads and drafts. */
export function useProjectRemoval(
  threads: readonly EnvironmentThreadShell[],
  routeTarget: ReturnType<typeof useSidebarRoute>["routeTarget"],
) {
  "use no memo"; // Keeps the latest route in a ref written during render.
  const router = useRouter();
  const deleteProject = useAtomCommand(projectEnvironment.delete, {
    reportFailure: false,
  });
  const routeTargetRef = useRef(routeTarget);
  routeTargetRef.current = routeTarget;

  // Returns whether the open page went away with the entry, or "failed".
  const removeMember = useCallback(
    async (
      project: SidebarProjectGroupMember,
      projectThreads: readonly EnvironmentThreadShell[],
    ): Promise<boolean | "failed"> => {
      const draftStore = useComposerDraftStore.getState();
      const memberThreads = projectThreads.filter(
        (thread) =>
          thread.environmentId === project.environmentId && thread.projectId === project.id,
      );
      const projectRef = scopeProjectRef(project.environmentId, project.id);
      const projectDraftThread = draftStore.getDraftThreadByProjectRef(projectRef);
      const memberRemovalNeedsNavigation = shouldNavigateAfterProjectRemoval({
        routeTarget: routeTargetRef.current,
        projectThreads: memberThreads,
        projectDraftId: projectDraftThread?.draftId ?? null,
      });

      const result = await deleteProject({
        environmentId: project.environmentId,
        input: {
          projectId: project.id,
          ...(memberThreads.length > 0 ? { force: true } : {}),
        },
      });
      if (result._tag === "Failure") {
        showCommandFailure(`Failed to remove "${project.title}"`, result);
        return "failed";
      }

      if (projectDraftThread) {
        draftStore.clearDraftThread(projectDraftThread.draftId);
      }
      draftStore.clearProjectDraftThreadId(projectRef);
      return memberRemovalNeedsNavigation;
    },
    [deleteProject],
  );

  return useCallback(
    async (projectGroup: SidebarProjectSnapshot, members: readonly SidebarProjectGroupMember[]) => {
      const api = readLocalApi();
      if (!api) return;

      const memberKeys = new Set(members.map((member) => `${member.environmentId}:${member.id}`));
      const projectThreads = threads.filter((thread) => memberKeys.has(threadProjectKey(thread)));
      const confirmed = await settlePromise(() =>
        api.dialogs.confirm(projectRemovalMessage(projectGroup, members, projectThreads.length)),
      );
      if (confirmed._tag === "Failure" || !confirmed.value) return;

      let shouldNavigate = false;
      for (const project of members) {
        const removal = await removeMember(project, projectThreads);
        if (removal === "failed") break;
        shouldNavigate ||= removal;
      }

      if (shouldNavigate) {
        void router.navigate({ to: "/" });
      }
    },
    [removeMember, router, threads],
  );
}
