import {
  canPreloadBrowsePath,
  filterFilesystemBrowseEntries,
  getFilesystemBrowsePath,
} from "@loop/runtime/state/filesystem";
import type { EnvironmentId, FilesystemBrowseResult } from "@loop/contracts";
import { CornerLeftUpIcon } from "lucide-react";
import { useCallback, useMemo } from "react";
import { ZedFolder } from "../icons/zed";
import { filesystemEnvironment } from "../../state/filesystem";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import {
  appendBrowsePathSegment,
  getBrowseDirectoryPath,
  hasTrailingPathSeparator,
  isExplicitRelativeProjectPath,
} from "../../lib/projectPaths";
import { buildBrowseGroups, ITEM_ICON_CLASS } from "../CommandPalette.logic";
import type { PaletteData } from "./usePaletteData";
import type { PaletteView } from "./usePaletteView";
import type { PaletteProjects } from "./usePaletteProjects";
import type { AddProjectTarget } from "./useAddProjectTarget";

const EMPTY_BROWSE_ENTRIES: FilesystemBrowseResult["entries"] = [];

/** Reads a folder ahead of showing it, so stepping into one has its entries ready. */
function usePrefetchBrowsePath({
  data,
  target,
  currentProjectCwdForBrowse,
}: {
  data: PaletteData;
  target: AddProjectTarget;
  currentProjectCwdForBrowse: string | null;
}) {
  const { environments } = data;
  const { browseEnvironmentId } = target;
  const loadBrowsePath = useAtomQueryRunner(filesystemEnvironment.browse, {
    reportFailure: false,
    reportDefect: false,
  });
  return useCallback(
    async (
      partialPath: string,
      environmentId: EnvironmentId | null = browseEnvironmentId,
      cwd: string | null = currentProjectCwdForBrowse,
    ): Promise<void> => {
      if (!environmentId) {
        return;
      }
      const environment = environments.find(
        (candidate) => candidate.environmentId === environmentId,
      );
      if (!canPreloadBrowsePath(environment?.connection.phase)) {
        return;
      }

      await loadBrowsePath({
        environmentId,
        input: {
          partialPath,
          ...(cwd ? { cwd } : {}),
        },
      });
    },
    [browseEnvironmentId, currentProjectCwdForBrowse, environments, loadBrowsePath],
  );
}

/** The folder list for the typed path. */
function useBrowseEntries({
  target,
  browsePath,
  currentProjectCwdForBrowse,
  relativePathNeedsActiveProject,
}: {
  target: AddProjectTarget;
  browsePath: ReturnType<typeof getFilesystemBrowsePath>;
  currentProjectCwdForBrowse: string | null;
  relativePathNeedsActiveProject: boolean;
}) {
  const { browseEnvironmentId } = target;
  const { isBrowsing } = browsePath;
  const browseQuery = useEnvironmentQuery(
    isBrowsing &&
      browsePath.directoryPath.length > 0 &&
      browseEnvironmentId !== null &&
      !relativePathNeedsActiveProject
      ? filesystemEnvironment.browse({
          environmentId: browseEnvironmentId,
          input: {
            partialPath: browsePath.directoryPath,
            ...(currentProjectCwdForBrowse ? { cwd: currentProjectCwdForBrowse } : {}),
          },
        })
      : null,
  );
  const browseResult = browseQuery.data;
  const isBrowsePending = browseQuery.isPending;
  const browseEntries = browseResult?.entries ?? EMPTY_BROWSE_ENTRIES;
  const { visibleEntries: visibleBrowseEntries, exactEntry: exactBrowseEntry } = useMemo(
    () => filterFilesystemBrowseEntries(browseEntries, browsePath.filterQuery),
    [browseEntries, browsePath.filterQuery],
  );
  return { browseResult, isBrowsePending, visibleBrowseEntries, exactBrowseEntry };
}

/** Steps into a folder and back out, once its entries are loaded. */
function useBrowseMoves({
  view,
  parentPath,
  prefetchBrowsePath,
}: {
  view: PaletteView;
  parentPath: string | null;
  prefetchBrowsePath: ReturnType<typeof usePrefetchBrowsePath>;
}) {
  const { query, browseNavigation, jumpToPath } = view;
  const browseTo = useCallback(
    async (name: string): Promise<void> => {
      const nextQuery = appendBrowsePathSegment(query, name);
      await browseNavigation.run(
        () => prefetchBrowsePath(getBrowseDirectoryPath(nextQuery)),
        () => jumpToPath(nextQuery),
      );
    },
    [browseNavigation, jumpToPath, prefetchBrowsePath, query],
  );

  const browseUp = useCallback(async (): Promise<void> => {
    if (parentPath === null) {
      return;
    }

    await browseNavigation.run(
      () => prefetchBrowsePath(parentPath),
      () => jumpToPath(parentPath),
    );
  }, [browseNavigation, jumpToPath, parentPath, prefetchBrowsePath]);

  return { browseTo, browseUp };
}

/** The typed path as a folder on the target machine, with what is in it. */
export function usePaletteBrowse({
  data,
  view,
  projects,
  target,
}: {
  data: PaletteData;
  view: PaletteView;
  projects: PaletteProjects;
  target: AddProjectTarget;
}) {
  const { query, addProjectCloneFlow } = view;
  const { currentProjectCwd, currentProjectEnvironmentId } = projects;
  const { browseEnvironmentId, browseEnvironmentPlatform } = target;
  const isRemoteProjectRepositoryStep = addProjectCloneFlow?.step === "repository";
  const browsePath = useMemo(
    () => getFilesystemBrowsePath(query, browseEnvironmentPlatform, !isRemoteProjectRepositoryStep),
    [browseEnvironmentPlatform, isRemoteProjectRepositoryStep, query],
  );
  const isBrowsing = browsePath.isBrowsing;
  const currentProjectCwdForBrowse =
    browseEnvironmentId && currentProjectEnvironmentId === browseEnvironmentId
      ? currentProjectCwd
      : null;
  const relativePathNeedsActiveProject =
    isExplicitRelativeProjectPath(query.trim()) && currentProjectCwdForBrowse === null;
  const { browseResult, isBrowsePending, visibleBrowseEntries, exactBrowseEntry } =
    useBrowseEntries({
      target,
      browsePath,
      currentProjectCwdForBrowse,
      relativePathNeedsActiveProject,
    });
  const prefetchBrowsePath = usePrefetchBrowsePath({ data, target, currentProjectCwdForBrowse });
  const { browseTo, browseUp } = useBrowseMoves({
    view,
    parentPath: browsePath.parentPath,
    prefetchBrowsePath,
  });

  // Resolve the add-project path from browse data when available. When the
  // query has a trailing separator (e.g. "~/projects/foo/"), parentPath is the
  // directory itself. Otherwise the user typed a partial leaf name, so we need
  // the exact browse entry's fullPath or fall back to the raw query.
  const resolvedAddProjectPath = hasTrailingPathSeparator(query)
    ? (browseResult?.parentPath ?? query.trim())
    : (exactBrowseEntry?.fullPath ?? query.trim());

  const canBrowseUp = !relativePathNeedsActiveProject && browsePath.canBrowseUp;

  const browseGroups = buildBrowseGroups({
    browseEntries: visibleBrowseEntries,
    browseQuery: query,
    canBrowseUp,
    upIcon: <CornerLeftUpIcon className={ITEM_ICON_CLASS} />,
    directoryIcon: <ZedFolder className={ITEM_ICON_CLASS} />,
    browseUp,
    browseTo,
  });

  return {
    browsePath,
    isBrowsing,
    currentProjectCwdForBrowse,
    relativePathNeedsActiveProject,
    prefetchBrowsePath,
    browseResult,
    isBrowsePending,
    exactBrowseEntry,
    resolvedAddProjectPath,
    browseGroups,
  };
}

export type PaletteBrowse = ReturnType<typeof usePaletteBrowse>;
