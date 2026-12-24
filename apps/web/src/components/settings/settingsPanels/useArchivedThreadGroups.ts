import { useMemo } from "react";
import { useComputerScope } from "../../sidebar/useComputerScope";
import { useArchivedThreadSnapshots } from "../../../lib/archivedThreadsState";

type ArchivedSnapshots = ReturnType<typeof useArchivedThreadSnapshots>["snapshots"];

/** Each project's archived threads, newest archive first; projects without one are left out. */
function groupArchivedThreads(archivedSnapshots: ArchivedSnapshots) {
  const projectsByEnvironmentAndId = new Map(
    archivedSnapshots.flatMap(({ environmentId, snapshot }) =>
      snapshot.projects.map(
        (project) =>
          [
            `${environmentId}:${project.id}`,
            {
              id: project.id,
              environmentId,
              name: project.title,
              cwd: project.workspaceRoot,
            },
          ] as const,
      ),
    ),
  );
  const threads = archivedSnapshots.flatMap(({ environmentId, snapshot }) =>
    snapshot.threads.map((thread) => ({
      ...thread,
      environmentId,
    })),
  );

  const archivedProjects = Array.from(projectsByEnvironmentAndId.values());
  const groups: Array<{
    readonly project: (typeof archivedProjects)[number];
    readonly threads: Array<(typeof threads)[number]>;
  }> = [];
  for (const project of archivedProjects) {
    const projectThreads: Array<(typeof threads)[number]> = [];
    for (const thread of threads) {
      if (thread.projectId === project.id && thread.environmentId === project.environmentId) {
        projectThreads.push(thread);
      }
    }
    if (projectThreads.length > 0) {
      groups.push({
        project,
        threads: projectThreads.toSorted((left, right) => {
          const leftKey = left.archivedAt ?? left.createdAt;
          const rightKey = right.archivedAt ?? right.createdAt;
          return rightKey.localeCompare(leftKey) || right.id.localeCompare(left.id);
        }),
      });
    }
  }
  return groups;
}

/** The archived threads of the machine oren is on. */
export function useArchivedThreadGroups() {
  const { scope } = useComputerScope();
  const environmentIds = useMemo(() => (scope ? [scope] : []), [scope]);
  const {
    snapshots: archivedSnapshots,
    error: archiveError,
    isLoading: isLoadingArchive,
    refresh: refreshArchivedThreads,
  } = useArchivedThreadSnapshots(environmentIds);

  const archivedGroups = useMemo(
    () => groupArchivedThreads(archivedSnapshots),
    [archivedSnapshots],
  );
  return { archivedGroups, archiveError, isLoadingArchive, refreshArchivedThreads };
}

export type ArchivedThreadGroup = ReturnType<
  typeof useArchivedThreadGroups
>["archivedGroups"][number];
