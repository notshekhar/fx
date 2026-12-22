import {
  type CommandPaletteOpenIntent,
  getCommandPaletteMode,
  type SearchOverlayMode,
} from "../CommandPalette.logic";
import { usePaletteData } from "./usePaletteData";
import { usePaletteView } from "./usePaletteView";
import { usePaletteProjects } from "./usePaletteProjects";
import { useAddProjectTarget } from "./useAddProjectTarget";
import { usePaletteBrowse } from "./usePaletteBrowse";
import { useProjectItems } from "./useProjectItems";
import { useThreadItems } from "./useThreadItems";
import { useAddProjectSources } from "./useAddProjectSources";
import { useOpenIntent } from "./useOpenIntent";
import { usePaletteActionItems } from "./usePaletteActionItems";
import { useAddProject } from "./useAddProject";
import { useCloneProject } from "./useCloneProject";
import { useFolderPicker } from "./useFolderPicker";
import { paletteSubmitState } from "./submitState";
import { usePaletteGroups } from "./usePaletteGroups";
import { paletteKeys } from "./paletteKeys";

export interface OpenCommandPaletteProps {
  readonly openIntent: CommandPaletteOpenIntent | null;
  readonly setOpen: (open: boolean) => void;
  readonly openOverlayMode: (mode: SearchOverlayMode) => void;
  readonly clearOpenIntent: () => void;
}

/**
 * Everything the open palette knows and can do. It only wires the hooks
 * together: each one takes what the ones above it return.
 */
export function usePalette({
  clearOpenIntent,
  openIntent,
  openOverlayMode,
  setOpen,
}: OpenCommandPaletteProps) {
  const data = usePaletteData();
  const view = usePaletteView();
  const projects = usePaletteProjects({ data });
  const target = useAddProjectTarget({ data, view });
  const browse = usePaletteBrowse({ data, view, projects, target });
  const projectItems = useProjectItems({ data, projects });
  const threadItems = useThreadItems({ data, view, projects });
  const sources = useAddProjectSources({ data, view, projects, target, browse, setOpen });
  useOpenIntent({
    openIntent,
    clearOpenIntent,
    view,
    projects,
    projectItems,
    openAddProjectFlow: sources.openAddProjectFlow,
  });
  const actionItems = usePaletteActionItems({
    data,
    projects,
    target,
    sources,
    projectThreadItems: projectItems.projectThreadItems,
    openOverlayMode,
  });
  const groups = usePaletteGroups({
    view,
    target,
    browse,
    sources,
    actionItems,
    projectItems,
    threadItems,
  });
  const addProject = useAddProject({ data, target, browse, setOpen });
  const clone = useCloneProject({
    view,
    target,
    browse,
    sources,
    handleAddProject: addProject.handleAddProject,
  });
  const submit = paletteSubmitState({ view, target, browse, clone });
  const picker = useFolderPicker({ data, view, target, browse, addProject });

  const paletteMode = getCommandPaletteMode({
    currentView: view.currentView,
    isBrowsing: browse.isBrowsing,
  });
  const isSubmenu = paletteMode === "submenu" || paletteMode === "submenu-browse";
  const submitPath = () => {
    if (submit.isCloneDestinationStep) {
      void clone.submitAddProjectCloneFlow(browse.resolvedAddProjectPath);
    } else {
      void addProject.handleAddProject(browse.resolvedAddProjectPath);
    }
  };
  const keys = paletteKeys({
    data,
    view,
    groups,
    submit,
    clone,
    isSubmenu,
    submitPath,
    setOpen,
  });

  return {
    data,
    view,
    target,
    browse,
    groups,
    clone,
    submit,
    picker,
    paletteMode,
    isSubmenu,
    submitPath,
    keys,
    isSearchingThreads: threadItems.isSearchingThreads,
  };
}

export type Palette = ReturnType<typeof usePalette>;
