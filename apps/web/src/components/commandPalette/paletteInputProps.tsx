import { ArrowLeftIcon, FolderPlusIcon } from "lucide-react";
import type { PaletteView } from "./usePaletteView";

/** How the input looks at each step: its hint, icon or back button, and room for the submit. */
export function paletteInputProps({
  view,
  isBrowsing,
  isSubmenu,
  placeholder,
  willCreateProjectPath,
}: {
  view: PaletteView;
  isBrowsing: boolean;
  isSubmenu: boolean;
  placeholder: string;
  willCreateProjectPath: boolean;
}) {
  const { addProjectCloneFlow, popView } = view;
  return {
    className:
      addProjectCloneFlow?.step === "repository"
        ? "pe-32"
        : isBrowsing
          ? willCreateProjectPath
            ? "pe-36"
            : "pe-16"
          : undefined,
    placeholder,
    wrapperClassName: isSubmenu
      ? "[&_[data-slot=autocomplete-start-addon]]:pointer-events-auto"
      : undefined,
    ...(isSubmenu
      ? {
          startAddon: (
            <button
              type="button"
              className="flex cursor-pointer items-center"
              aria-label="Back"
              onClick={popView}
            >
              <ArrowLeftIcon />
            </button>
          ),
        }
      : isBrowsing
        ? { startAddon: <FolderPlusIcon /> }
        : {}),
  };
}

/** What the empty list says instead of its default, when this step has something better. */
export function paletteEmptyMessage({
  flow,
  relativePathNeedsActiveProject,
  willCreateProjectPath,
  isSearchingThreads,
}: {
  flow: PaletteView["addProjectCloneFlow"];
  relativePathNeedsActiveProject: boolean;
  willCreateProjectPath: boolean;
  isSearchingThreads: boolean;
}): string | undefined {
  if (flow?.step === "repository") {
    return flow.source === "url"
      ? "Enter a Git clone URL and press Enter to continue."
      : "Enter a repository path and press Enter to look it up.";
  }
  if (flow?.step === "confirm") return "Choose a destination path and press Enter to clone.";
  if (relativePathNeedsActiveProject) return "Relative paths require an active project.";
  if (willCreateProjectPath) {
    return "Press Enter to create this folder and add it as a project.";
  }
  return isSearchingThreads ? "Searching thread messages…" : undefined;
}
