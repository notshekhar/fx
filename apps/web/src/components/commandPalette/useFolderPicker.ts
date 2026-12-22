import { useMemo, useState } from "react";
import { readLocalApi } from "../../localApi";
import { hasTrailingPathSeparator, resolveProjectPathForDispatch } from "../../lib/projectPaths";
import { parseWslUncPath } from "../../wslPaths";
import { showPaletteError } from "./paletteErrors";
import type { PaletteData } from "./usePaletteData";
import type { PaletteView } from "./usePaletteView";
import type { AddProjectTarget } from "./useAddProjectTarget";
import type { PaletteBrowse } from "./usePaletteBrowse";
import type { AddProject } from "./useAddProject";
import { pickProjectFolder, resolvePickedWslProject } from "./pickProjectFolder";

/** Whether the system's folder dialog can be offered here, and where it should start. */
function useFileManagerPath({
  data,
  view,
  target,
  browse,
}: {
  data: PaletteData;
  view: PaletteView;
  target: AddProjectTarget;
  browse: PaletteBrowse;
}) {
  const { primaryEnvironmentId } = data;
  const { query } = view;
  const { browseDesktopInstanceId, browseEnvironmentId, browseEnvironmentIsDesktopLocal } = target;
  const { browsePath, browseResult, currentProjectCwdForBrowse, isBrowsing } = browse;
  const { directoryPath: browseDirectoryPath } = browsePath;
  const canOpenProjectFromFileManager =
    isBrowsing &&
    browseEnvironmentId !== null &&
    // For a desktop-local (WSL) env, only offer the picker once we have resolved
    // its desktop pool instance id. Without it pickFolder can't be routed to the
    // WSL filesystem and would open the primary (Windows) picker, then add the
    // chosen Windows path against the WSL env -- a wrong-path footgun. Stay
    // hidden until the bootstrap mapping is available rather than mis-routing.
    (browseEnvironmentId === primaryEnvironmentId ||
      (browseEnvironmentIsDesktopLocal && browseDesktopInstanceId !== null)) &&
    typeof window !== "undefined" &&
    window.desktopBridge !== undefined;
  const fileManagerInitialPath = useMemo(() => {
    if (!canOpenProjectFromFileManager) {
      return undefined;
    }

    const trimmedQuery = query.trim();
    if (trimmedQuery.length === 0) {
      return undefined;
    }

    const initialPath = hasTrailingPathSeparator(query)
      ? (browseResult?.parentPath ?? trimmedQuery)
      : browseDirectoryPath || trimmedQuery;

    const resolvedPath = resolveProjectPathForDispatch(initialPath, currentProjectCwdForBrowse);
    return resolvedPath.length > 0 ? resolvedPath : undefined;
  }, [
    browseDirectoryPath,
    browseResult?.parentPath,
    canOpenProjectFromFileManager,
    currentProjectCwdForBrowse,
    query,
  ]);
  return { canOpenProjectFromFileManager, fileManagerInitialPath };
}

/** "Open in Finder": picks the project folder in the system's own dialog. */
export function useFolderPicker({
  data,
  view,
  target,
  browse,
  addProject,
}: {
  data: PaletteData;
  view: PaletteView;
  target: AddProjectTarget;
  browse: PaletteBrowse;
  addProject: AddProject;
}) {
  const { handleAddProject, handleAddProjectForEnvironment } = addProject;
  const [isPickingProjectFolder, setIsPickingProjectFolder] = useState(false);
  const { canOpenProjectFromFileManager, fileManagerInitialPath } = useFileManagerPath({
    data,
    view,
    target,
    browse,
  });

  const handleOpenProjectFromFileManager = async () => {
    if (!canOpenProjectFromFileManager || isPickingProjectFolder) {
      return;
    }
    const api = readLocalApi();
    if (!api) {
      return;
    }

    setIsPickingProjectFolder(true);
    const picked = await pickProjectFolder({
      api,
      data,
      target,
      initialPath: fileManagerInitialPath,
    });
    setIsPickingProjectFolder(false);
    if (!picked) return;

    if (!parseWslUncPath(picked.path)) {
      await handleAddProject(picked.path);
      return;
    }
    const selection = await resolvePickedWslProject(picked, data);
    if (!selection) {
      showPaletteError(
        "Could not add WSL project",
        "Start the matching WSL backend, then choose the folder again.",
      );
      return;
    }
    await handleAddProjectForEnvironment({
      environmentId: selection.environmentId,
      rawCwd: selection.linuxPath,
      platform: "Linux",
      currentProjectCwd: null,
    });
  };

  return {
    canOpenProjectFromFileManager,
    isPickingProjectFolder,
    handleOpenProjectFromFileManager,
  };
}

export type FolderPicker = ReturnType<typeof useFolderPicker>;
