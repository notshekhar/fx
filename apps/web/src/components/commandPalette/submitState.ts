import { canCreateProjectInEnvironment } from "@loop/runtime/operations/projects";
import { hasTrailingPathSeparator } from "../../lib/projectPaths";
import { isMacPlatform } from "../../lib/utils";
import type { PaletteView } from "./usePaletteView";
import type { AddProjectTarget } from "./useAddProjectTarget";
import type { PaletteBrowse } from "./usePaletteBrowse";
import type { CloneProject } from "./useCloneProject";

/** What Enter would do with the typed path or repository, and how the button says it. */
export function paletteSubmitState({
  view,
  target,
  browse,
  clone,
}: {
  view: PaletteView;
  target: AddProjectTarget;
  browse: PaletteBrowse;
  clone: CloneProject;
}) {
  const { addProjectCloneFlow, highlightedItemValue, query } = view;
  const { browseEnvironment } = target;
  const {
    browseResult,
    exactBrowseEntry,
    isBrowsePending,
    isBrowsing,
    relativePathNeedsActiveProject,
  } = browse;
  const { isRemoteProjectPending } = clone;
  const hasHighlightedBrowseItem = highlightedItemValue?.startsWith("browse:") ?? false;
  const canSubmitBrowsePath =
    isBrowsing &&
    !relativePathNeedsActiveProject &&
    canCreateProjectInEnvironment(browseEnvironment?.connection.phase);
  const willCreateProjectPath =
    canSubmitBrowsePath &&
    !isBrowsePending &&
    query.trim().length > 0 &&
    !hasHighlightedBrowseItem &&
    (hasTrailingPathSeparator(query) ? !browseResult : exactBrowseEntry === null);
  const useMetaForMod = isMacPlatform(navigator.platform);
  const submitModifierLabel = useMetaForMod ? "\u2318" : "Ctrl";
  const isCloneDestinationStep = addProjectCloneFlow?.step === "confirm";
  const submitActionLabel = isCloneDestinationStep
    ? willCreateProjectPath
      ? "Create & Clone"
      : "Clone"
    : willCreateProjectPath
      ? "Create & Add"
      : "Add";
  const addShortcutLabel = hasHighlightedBrowseItem ? `${submitModifierLabel} Enter` : "Enter";
  const remoteProjectButtonLabel = addProjectCloneFlow
    ? addProjectCloneFlow.source === "url"
      ? "Continue"
      : "Lookup"
    : null;
  const canSubmitRemoteProjectFlow =
    addProjectCloneFlow?.step === "repository" &&
    query.trim().length > 0 &&
    canCreateProjectInEnvironment(browseEnvironment?.connection.phase) &&
    !isRemoteProjectPending;

  return {
    hasHighlightedBrowseItem,
    canSubmitBrowsePath,
    willCreateProjectPath,
    isCloneDestinationStep,
    submitActionLabel,
    addShortcutLabel,
    remoteProjectButtonLabel,
    canSubmitRemoteProjectFlow,
  };
}

export type PaletteSubmitState = ReturnType<typeof paletteSubmitState>;
