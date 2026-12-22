import { scopeProjectRef, scopeThreadRef } from "@loop/runtime/environment";
import { canCreateProjectInEnvironment } from "@loop/runtime/operations/projects";
import { isAtomCommandInterrupted, settlePromise } from "@loop/runtime/state/runtime";
import type { EnvironmentId } from "@loop/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { findProjectByPath, inferProjectTitleFromPath } from "../../lib/projectPaths";
import { getLatestThreadForProject } from "../../lib/threadSort";
import { newProjectId } from "../../lib/utils";
import { buildThreadRouteParams } from "../../threadRoutes";
import { resolveDefaultProviderModelSelection } from "../../providerInstances";
import { showEnvironmentUnavailable, showPaletteFailure } from "./paletteErrors";
import type { PaletteData, PaletteProject } from "./usePaletteData";
import type { AddProjectTarget } from "./useAddProjectTarget";
import type { PaletteBrowse } from "./usePaletteBrowse";
import { resolveNewProjectPath } from "./projectPath";

/** Opens a project that is already in the app: at its newest thread, or a new one. */
function useOpenExistingProject({
  data,
  setOpen,
}: {
  data: PaletteData;
  setOpen: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const { clientSettings, handleNewThread, threads } = data;
  return useCallback(
    async (existing: PaletteProject) => {
      const latestThread = getLatestThreadForProject(
        threads.filter((thread) => thread.environmentId === existing.environmentId),
        existing.id,
        clientSettings.sidebarThreadSortOrder,
      );
      if (latestThread) {
        await navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(
            scopeThreadRef(latestThread.environmentId, latestThread.id),
          ),
        });
      } else {
        const navigationResult = await settlePromise(() =>
          handleNewThread(scopeProjectRef(existing.environmentId, existing.id)),
        );
        if (navigationResult._tag === "Failure") {
          showPaletteFailure("Failed to open project", navigationResult);
          return;
        }
      }
      setOpen(false);
    },
    [clientSettings.sidebarThreadSortOrder, handleNewThread, navigate, setOpen, threads],
  );
}

function useCreateProject({
  data,
  setOpen,
}: {
  data: PaletteData;
  setOpen: (open: boolean) => void;
}) {
  const createProject = useAtomCommand(projectEnvironment.create, {
    reportFailure: false,
  });
  const { environments, handleNewThread, primaryEnvironmentId, providers } = data;
  return useCallback(
    async (environmentId: EnvironmentId, cwd: string) => {
      const projectId = newProjectId();
      const targetEnvironmentProviders =
        environments.find((environment) => environment.environmentId === environmentId)
          ?.serverConfig?.providers ?? (environmentId === primaryEnvironmentId ? providers : []);
      const createResult = await createProject({
        environmentId,
        input: {
          projectId,
          title: inferProjectTitleFromPath(cwd),
          workspaceRoot: cwd,
          createWorkspaceRootIfMissing: true,
          defaultModelSelection: resolveDefaultProviderModelSelection(
            targetEnvironmentProviders,
            null,
          ),
        },
      });
      if (createResult._tag === "Failure") {
        if (!isAtomCommandInterrupted(createResult)) {
          showPaletteFailure("Failed to add project", createResult);
        }
        return;
      }

      const navigationResult = await settlePromise(() =>
        handleNewThread(scopeProjectRef(environmentId, projectId)),
      );
      if (navigationResult._tag === "Failure") {
        showPaletteFailure("Failed to add project", navigationResult);
        return;
      }
      setOpen(false);
    },
    [createProject, environments, handleNewThread, primaryEnvironmentId, providers, setOpen],
  );
}

/** Turns a folder into a project, or opens the one that is already there. */
export function useAddProject({
  data,
  target,
  browse,
  setOpen,
}: {
  data: PaletteData;
  target: AddProjectTarget;
  browse: PaletteBrowse;
  setOpen: (open: boolean) => void;
}) {
  const { environments, projects } = data;
  const { browseEnvironmentId, browseEnvironmentPlatform } = target;
  const { currentProjectCwdForBrowse } = browse;
  const openExistingProject = useOpenExistingProject({ data, setOpen });
  const createNewProject = useCreateProject({ data, setOpen });

  const handleAddProjectForEnvironment = useCallback(
    async (input: {
      readonly environmentId: EnvironmentId;
      readonly rawCwd: string;
      readonly platform: string;
      readonly currentProjectCwd: string | null;
    }) => {
      const environment = environments.find(
        (candidate) => candidate.environmentId === input.environmentId,
      );
      if (!canCreateProjectInEnvironment(environment?.connection.phase)) {
        showEnvironmentUnavailable(environment);
        return;
      }
      const cwd = resolveNewProjectPath({
        path: input.rawCwd,
        platform: input.platform,
        currentProjectCwd: input.currentProjectCwd,
        failureTitle: "Failed to add project",
      });
      if (cwd === null) return;

      const existing = findProjectByPath(
        projects.filter((project) => project.environmentId === input.environmentId),
        cwd,
      );
      if (existing) {
        await openExistingProject(existing);
        return;
      }
      await createNewProject(input.environmentId, cwd);
    },
    [createNewProject, environments, openExistingProject, projects],
  );

  const handleAddProject = useCallback(
    async (rawCwd: string) => {
      if (!browseEnvironmentId) return;
      await handleAddProjectForEnvironment({
        environmentId: browseEnvironmentId,
        rawCwd,
        platform: browseEnvironmentPlatform,
        currentProjectCwd: currentProjectCwdForBrowse,
      });
    },
    [
      browseEnvironmentId,
      browseEnvironmentPlatform,
      currentProjectCwdForBrowse,
      handleAddProjectForEnvironment,
    ],
  );

  return { handleAddProject, handleAddProjectForEnvironment };
}

export type AddProject = ReturnType<typeof useAddProject>;
