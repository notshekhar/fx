import { useMemo } from "react";
import {
  buildRootGroups,
  type CommandPaletteView,
  filterCommandPaletteGroups,
} from "../CommandPalette.logic";
import { buildAddProjectRemoteSourceReadiness } from "./addProjectSources";
import type { PaletteView } from "./usePaletteView";
import type { AddProjectTarget } from "./useAddProjectTarget";
import type { PaletteBrowse } from "./usePaletteBrowse";
import type { ProjectItems } from "./useProjectItems";
import type { ThreadItems } from "./useThreadItems";
import { buildAddProjectSourceGroups } from "./sourceItems";
import type { AddProjectSources } from "./useAddProjectSources";
import { usePaletteActionItems } from "./usePaletteActionItems";

/** The rows the palette shows for where it is and what is typed. */
export function usePaletteGroups({
  view,
  target,
  browse,
  sources,
  actionItems,
  projectItems,
  threadItems,
}: {
  view: PaletteView;
  target: AddProjectTarget;
  browse: PaletteBrowse;
  sources: AddProjectSources;
  actionItems: ReturnType<typeof usePaletteActionItems>;
  projectItems: ProjectItems;
  threadItems: ThreadItems;
}): CommandPaletteView["groups"] {
  const { addProjectCloneFlow, addProjectEnvironmentId, currentView, deferredQuery } = view;
  const { sourceControlDiscovery } = target;
  const { browseGroups, isBrowsing, relativePathNeedsActiveProject } = browse;
  const { projectSearchItems } = projectItems;
  const { allThreadItems, recentThreadItems } = threadItems;
  const rootGroups = buildRootGroups({ actionItems, recentThreadItems });
  const sourceSelectionViewValue =
    addProjectEnvironmentId === null ? null : `sources:${addProjectEnvironmentId}`;
  const activeGroups =
    addProjectEnvironmentId !== null &&
    currentView !== null &&
    currentView.groups[0]?.value === sourceSelectionViewValue
      ? buildAddProjectSourceGroups(
          addProjectEnvironmentId,
          buildAddProjectRemoteSourceReadiness(sourceControlDiscovery.data),
          sources.sourceActions,
        )
      : (currentView?.groups ?? rootGroups);

  const filteredGroups = filterCommandPaletteGroups({
    activeGroups,
    query: deferredQuery,
    isInSubmenu: currentView !== null,
    projectSearchItems: projectSearchItems,
    threadSearchItems: allThreadItems,
  });
  const cloneDestinationBrowseGroups = useMemo(
    () =>
      browseGroups.map((group) =>
        group.value === "directories" ? { ...group, label: "Select where to clone" } : group,
      ),
    [browseGroups],
  );

  if (addProjectCloneFlow?.step === "repository") return [];
  if (addProjectCloneFlow?.step === "confirm") {
    return relativePathNeedsActiveProject ? [] : cloneDestinationBrowseGroups;
  }
  if (isBrowsing) return relativePathNeedsActiveProject ? [] : browseGroups;
  return filteredGroups;
}
