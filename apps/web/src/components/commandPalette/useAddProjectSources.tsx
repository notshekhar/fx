import { canCreateProjectInEnvironment } from "@loop/runtime/operations/projects";
import type { EnvironmentId } from "@loop/contracts";
import { useNavigate } from "@tanstack/react-router";
import { FolderPlusIcon } from "lucide-react";
import { useCallback, useMemo } from "react";
import { ensureBrowseDirectoryPath, getBrowseDirectoryPath } from "../../lib/projectPaths";
import {
  ADDON_ICON_CLASS,
  type CommandPaletteActionItem,
  type CommandPaletteView,
  ITEM_ICON_CLASS,
} from "../CommandPalette.logic";
import {
  type AddProjectRemoteSource,
  buildAddProjectRemoteSourceReadiness,
  remoteProjectSourceIcon,
} from "./addProjectSources";
import { showEnvironmentUnavailable, showPaletteError } from "./paletteErrors";
import { useComputerScope } from "../sidebar/useComputerScope";
import type { PaletteData } from "./usePaletteData";
import type { PaletteView } from "./usePaletteView";
import type { PaletteProjects } from "./usePaletteProjects";
import type { AddProjectTarget } from "./useAddProjectTarget";
import type { PaletteBrowse } from "./usePaletteBrowse";
import { type AddProjectSourceActions, buildAddProjectSourceGroups } from "./sourceItems";

/** Where browsing starts on a machine: its configured base folder, or home. */
function useInitialBrowsePath({ data }: { data: PaletteData }) {
  const { environments } = data;
  return useCallback(
    (environmentId: EnvironmentId | null): string => {
      const environment = environments.find(
        (candidate) => candidate.environmentId === environmentId,
      );
      const environmentSettings = environment?.serverConfig?.settings ?? null;
      const baseDirectory = environmentSettings?.addProjectBaseDirectory?.trim() ?? "";
      if (baseDirectory.length === 0) {
        return "~/";
      }
      return ensureBrowseDirectoryPath(baseDirectory);
    },
    [environments],
  );
}

function useStartBrowse({
  view: paletteView,
  projects,
  browse,
  getAddProjectInitialQuery,
}: {
  view: PaletteView;
  projects: PaletteProjects;
  browse: PaletteBrowse;
  getAddProjectInitialQuery: ReturnType<typeof useInitialBrowsePath>;
}) {
  const {
    browseNavigation,
    pushPaletteView,
    setAddProjectCloneFlow,
    setAddProjectEnvironmentId,
  } = paletteView;
  const { currentProjectCwd, currentProjectEnvironmentId } = projects;
  const { prefetchBrowsePath } = browse;
  return useCallback(
    async (environmentId: EnvironmentId): Promise<void> => {
      const initialQuery = getAddProjectInitialQuery(environmentId);
      const initialBrowsePath = getBrowseDirectoryPath(initialQuery);
      const browseCwd = currentProjectEnvironmentId === environmentId ? currentProjectCwd : null;
      const view: CommandPaletteView = {
        addonIcon: <FolderPlusIcon className={ADDON_ICON_CLASS} />,
        groups: [],
        initialQuery,
      };

      await browseNavigation.run(
        () =>
          initialBrowsePath.length > 0
            ? prefetchBrowsePath(initialBrowsePath, environmentId, browseCwd)
            : Promise.resolve(),
        () => {
          setAddProjectEnvironmentId(environmentId);
          setAddProjectCloneFlow(null);
          pushPaletteView(view);
        },
      );
    },
    [
      browseNavigation,
      currentProjectCwd,
      currentProjectEnvironmentId,
      getAddProjectInitialQuery,
      prefetchBrowsePath,
      pushPaletteView,
      setAddProjectCloneFlow,
      setAddProjectEnvironmentId,
    ],
  );
}

function useSourceActions({
  data,
  view,
  projects,
  browse,
  setOpen,
}: {
  data: PaletteData;
  view: PaletteView;
  projects: PaletteProjects;
  browse: PaletteBrowse;
  setOpen: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const { pushPaletteView, setAddProjectCloneFlow, setAddProjectEnvironmentId } = view;
  const getAddProjectInitialQuery = useInitialBrowsePath({ data });
  const startAddProjectBrowse = useStartBrowse({
    view,
    projects,
    browse,
    getAddProjectInitialQuery,
  });

  const startAddProjectClone = useCallback(
    (environmentId: EnvironmentId, source: AddProjectRemoteSource): void => {
      setAddProjectEnvironmentId(environmentId);
      setAddProjectCloneFlow({ step: "repository", environmentId, source });
      pushPaletteView({
        addonIcon: remoteProjectSourceIcon(source, ADDON_ICON_CLASS),
        groups: [],
        initialQuery: "",
      });
    },
    [pushPaletteView, setAddProjectCloneFlow, setAddProjectEnvironmentId],
  );

  const openSourceControlSettings = useCallback(() => {
    setOpen(false);
    void navigate({ to: "/settings/source-control" });
  }, [navigate, setOpen]);

  const sourceActions = useMemo<AddProjectSourceActions>(
    () => ({
      browse: startAddProjectBrowse,
      clone: startAddProjectClone,
      openSettings: openSourceControlSettings,
    }),
    [openSourceControlSettings, startAddProjectBrowse, startAddProjectClone],
  );
  return { getAddProjectInitialQuery, sourceActions };
}

/** On the sidebar's computer when it can take one; asks which machine otherwise. */
function useOpenAddProjectFlow({
  view,
  target,
  startAddProjectSourceSelection,
}: {
  view: PaletteView;
  target: AddProjectTarget;
  startAddProjectSourceSelection: (environmentId: EnvironmentId) => void;
}) {
  const { pushPaletteView } = view;
  const { addProjectEnvironmentOptions, defaultAddProjectEnvironmentId } = target;
  const addProjectEnvironmentItems: CommandPaletteActionItem[] = addProjectEnvironmentOptions.map(
    (option) => ({
      kind: "action",
      value: `action:add-project:environment:${option.environmentId}`,
      searchTerms: [option.label, option.environmentId, option.isPrimary ? "this device" : ""],
      title: option.label,
      description: option.isConnected
        ? option.isPrimary
          ? "This device"
          : option.environmentId
        : option.status,
      disabled: !option.isConnected,
      icon: <FolderPlusIcon className={ITEM_ICON_CLASS} />,
      keepOpen: true,
      run: async () => {
        startAddProjectSourceSelection(option.environmentId);
      },
    }),
  );

  const addProjectEnvironmentGroups = useMemo<CommandPaletteView["groups"]>(
    () => [
      {
        value: "environments",
        label: "Environments",
        items: addProjectEnvironmentItems,
      },
    ],
    [addProjectEnvironmentItems],
  );

  const { scope } = useComputerScope();
  const shown = addProjectEnvironmentOptions.find(
    (option) => option.environmentId === scope && option.isConnected,
  );

  return useCallback(() => {
    if (shown) {
      startAddProjectSourceSelection(shown.environmentId);
      return;
    }
    if (addProjectEnvironmentOptions.length > 1 || defaultAddProjectEnvironmentId === null) {
      pushPaletteView({
        addonIcon: <FolderPlusIcon className={ADDON_ICON_CLASS} />,
        groups: addProjectEnvironmentGroups,
      });
      return;
    }

    const environmentId = defaultAddProjectEnvironmentId;
    if (!environmentId) {
      showPaletteError("Unable to browse projects", "No environment is available.");
      return;
    }

    void startAddProjectSourceSelection(environmentId);
  }, [
    addProjectEnvironmentGroups,
    addProjectEnvironmentOptions.length,
    defaultAddProjectEnvironmentId,
    pushPaletteView,
    shown,
    startAddProjectSourceSelection,
  ]);
}

/** The steps that lead from "Add project" to a folder or a repository to clone. */
export function useAddProjectSources({
  data,
  view,
  projects,
  target,
  browse,
  setOpen,
}: {
  data: PaletteData;
  view: PaletteView;
  projects: PaletteProjects;
  target: AddProjectTarget;
  browse: PaletteBrowse;
  setOpen: (open: boolean) => void;
}) {
  const { environments } = data;
  const { pushPaletteView, setAddProjectCloneFlow, setAddProjectEnvironmentId } = view;
  const { browseEnvironmentId, sourceControlDiscovery } = target;
  const { getAddProjectInitialQuery, sourceActions } = useSourceActions({
    data,
    view,
    projects,
    browse,
    setOpen,
  });

  const startAddProjectSourceSelection = useCallback(
    (environmentId: EnvironmentId): void => {
      const environment = environments.find(
        (candidate) => candidate.environmentId === environmentId,
      );
      if (!canCreateProjectInEnvironment(environment?.connection.phase)) {
        showEnvironmentUnavailable(environment);
        return;
      }
      setAddProjectEnvironmentId(environmentId);
      setAddProjectCloneFlow(null);
      pushPaletteView({
        addonIcon: <FolderPlusIcon className={ADDON_ICON_CLASS} />,
        groups: buildAddProjectSourceGroups(
          environmentId,
          buildAddProjectRemoteSourceReadiness(
            browseEnvironmentId === environmentId ? sourceControlDiscovery.data : null,
          ),
          sourceActions,
        ),
      });
    },
    [
      browseEnvironmentId,
      environments,
      pushPaletteView,
      setAddProjectCloneFlow,
      setAddProjectEnvironmentId,
      sourceActions,
      sourceControlDiscovery.data,
    ],
  );

  const openAddProjectFlow = useOpenAddProjectFlow({
    view,
    target,
    startAddProjectSourceSelection,
  });

  return { getAddProjectInitialQuery, sourceActions, openAddProjectFlow };
}

export type AddProjectSources = ReturnType<typeof useAddProjectSources>;
