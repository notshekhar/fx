import { scopeProjectRef, scopeThreadRef } from "@loop/runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { getLatestThreadForProject, sortThreads } from "../../lib/threadSort";
import { buildThreadRouteParams } from "../../threadRoutes";
import {
  buildProjectActionItems,
  enumerateCommandPaletteItems,
  ITEM_ICON_CLASS,
} from "../CommandPalette.logic";
import { ProjectFavicon } from "../ProjectFavicon";
import { useComputerScope } from "../sidebar/useComputerScope";
import type { PaletteData, PaletteProject } from "./usePaletteData";
import type { PaletteProjects } from "./usePaletteProjects";

/** Goes to the newest thread of a project's group, or starts one where there is none. */
function useOpenProject({ data, projects }: { data: PaletteData; projects: PaletteProjects }) {
  const { clientSettings, threads } = data;
  const openThreadOrStart = useOpenThreadOrStart(data);
  const { projectGroupByTargetKey } = projects;
  return useMemo(
    () => async (project: PaletteProject) => {
      const group = projectGroupByTargetKey.get(`${project.environmentId}:${project.id}`);
      const groupedProjectKeys = group
        ? new Set(
            group.memberProjectRefs.map(
              (projectRef) => `${projectRef.environmentId}:${projectRef.projectId}`,
            ),
          )
        : null;
      const latestThread = groupedProjectKeys
        ? (sortThreads(
            threads.filter(
              (thread) =>
                thread.archivedAt === null &&
                groupedProjectKeys.has(`${thread.environmentId}:${thread.projectId}`),
            ),
            clientSettings.sidebarThreadSortOrder,
          )[0] ?? null)
        : getLatestThreadForProject(
            threads.filter((thread) => thread.environmentId === project.environmentId),
            project.id,
            clientSettings.sidebarThreadSortOrder,
          );
      await openThreadOrStart(project, latestThread);
    },
    [clientSettings.sidebarThreadSortOrder, openThreadOrStart, projectGroupByTargetKey, threads],
  );
}

function useOpenThreadOrStart({ handleNewThread }: PaletteData) {
  const navigate = useNavigate();
  return useCallback(
    async (project: PaletteProject, thread: PaletteData["threads"][number] | null) => {
      if (!thread) {
        await handleNewThread(scopeProjectRef(project.environmentId, project.id));
        return;
      }
      await navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
      });
    },
    [handleNewThread, navigate],
  );
}

/** The projects on the sidebar's computer, to move the sidebar to: never to the same project elsewhere. */
function useProjectSwitchItems(data: PaletteData) {
  const { clientSettings, projects, threads } = data;
  const { scope } = useComputerScope();
  const openThreadOrStart = useOpenThreadOrStart(data);
  return useMemo(() => {
    const here = threads.filter((thread) => thread.environmentId === scope);
    return buildProjectActionItems({
      projects: projects.filter((project) => project.environmentId === scope),
      valuePrefix: "project",
      icon: projectIcon,
      runProject: (project) =>
        openThreadOrStart(project, getLatestThreadForProject(here, project.id, clientSettings.sidebarThreadSortOrder)),
    });
  }, [clientSettings.sidebarThreadSortOrder, openThreadOrStart, projects, scope, threads]);
}

function projectIcon(project: PaletteProject) {
  return (
    <ProjectFavicon
      environmentId={project.environmentId}
      cwd={project.workspaceRoot}
      className={ITEM_ICON_CLASS}
    />
  );
}

/** The projects to open, to start a thread in, and to switch the sidebar to. */
export function useProjectItems({
  data,
  projects,
}: {
  data: PaletteData;
  projects: PaletteProjects;
}) {
  const { environments, handleNewThread } = data;
  const { contextualProjectRef, environmentLabelById, pickerProjects, projectGroupByTargetKey } =
    projects;
  const openProjectFromSearch = useOpenProject({ data, projects });
  const projectSearchTerms = useCallback(
    (project: PaletteProject) => {
      const group = projectGroupByTargetKey.get(`${project.environmentId}:${project.id}`);
      return group?.memberProjects.flatMap((member) => [member.title, member.workspaceRoot]) ?? [];
    },
    [projectGroupByTargetKey],
  );

  const projectSearchItems = useMemo(
    () =>
      buildProjectActionItems({
        projects: pickerProjects,
        valuePrefix: "project",
        searchTerms: projectSearchTerms,
        icon: projectIcon,
        runProject: openProjectFromSearch,
        ...(environments.length > 1
          ? { machineLabel: (project) => environmentLabelById.get(project.environmentId) ?? null }
          : {}),
      }),
    [
      environmentLabelById,
      environments.length,
      openProjectFromSearch,
      pickerProjects,
      projectSearchTerms,
    ],
  );

  const projectThreadItems = useMemo(
    () =>
      enumerateCommandPaletteItems(
        buildProjectActionItems({
          projects: pickerProjects,
          valuePrefix: "new-thread-in",
          searchTerms: projectSearchTerms,
          icon: projectIcon,
          runProject: async (project) => {
            const group = projectGroupByTargetKey.get(`${project.environmentId}:${project.id}`);
            const contextualRefBelongsToGroup =
              contextualProjectRef !== null &&
              group?.memberProjectRefs.some(
                (projectRef) =>
                  projectRef.environmentId === contextualProjectRef.environmentId &&
                  projectRef.projectId === contextualProjectRef.projectId,
              );
            await handleNewThread(
              contextualRefBelongsToGroup
                ? contextualProjectRef
                : scopeProjectRef(project.environmentId, project.id),
            );
          },
        }),
      ),
    [
      contextualProjectRef,
      handleNewThread,
      pickerProjects,
      projectGroupByTargetKey,
      projectSearchTerms,
    ],
  );

  const projectSwitchItems = useProjectSwitchItems(data);
  return { projectSearchItems, projectThreadItems, projectSwitchItems };
}

export type ProjectItems = ReturnType<typeof useProjectItems>;
