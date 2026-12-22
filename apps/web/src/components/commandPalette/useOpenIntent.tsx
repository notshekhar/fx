import { SquarePenIcon } from "lucide-react";
import { useLayoutEffect } from "react";
import { ZedFolder } from "../icons/zed";
import {
  ADDON_ICON_CLASS,
  type CommandPaletteActionItem,
  type CommandPaletteOpenIntent,
  enumerateCommandPaletteItems,
} from "../CommandPalette.logic";
import type { PaletteView } from "./usePaletteView";
import type { PaletteProjects } from "./usePaletteProjects";
import type { ProjectItems } from "./useProjectItems";

/** The project the user is already in goes first: it is the one they most likely mean. */
function currentProjectFirst(
  items: ReadonlyArray<CommandPaletteActionItem>,
  valuePrefix: string,
  { currentProjectEnvironmentId, currentProjectId }: PaletteProjects,
) {
  const currentValue =
    currentProjectEnvironmentId && currentProjectId
      ? `${valuePrefix}:${currentProjectEnvironmentId}:${currentProjectId}`
      : null;
  const prioritized = currentValue
    ? [
        ...items.filter((item) => item.value === currentValue),
        ...items.filter((item) => item.value !== currentValue),
      ]
    : items;
  return enumerateCommandPaletteItems(prioritized);
}

/** Opens the palette at the view it was asked for, once that view has something to list. */
export function useOpenIntent({
  openIntent,
  clearOpenIntent,
  view,
  projects,
  projectItems,
  openAddProjectFlow,
}: {
  openIntent: CommandPaletteOpenIntent | null;
  clearOpenIntent: () => void;
  view: PaletteView;
  projects: PaletteProjects;
  projectItems: ProjectItems;
  openAddProjectFlow: () => void;
}) {
  const { pushPaletteView, startOver } = view;
  const { projectSearchItems, projectThreadItems } = projectItems;

  useLayoutEffect(() => {
    if (openIntent?.kind !== "add-project") {
      return;
    }
    clearOpenIntent();
    openAddProjectFlow();
  }, [clearOpenIntent, openAddProjectFlow, openIntent]);

  useLayoutEffect(() => {
    if (openIntent?.kind !== "new-thread-in" || projectThreadItems.length === 0) {
      return;
    }
    clearOpenIntent();
    startOver();
    pushPaletteView({
      addonIcon: <SquarePenIcon className={ADDON_ICON_CLASS} />,
      groups: [
        {
          value: "projects",
          label: "Projects",
          items: currentProjectFirst(projectThreadItems, "new-thread-in", projects),
        },
      ],
    });
  }, [clearOpenIntent, openIntent, projectThreadItems, projects, pushPaletteView, startOver]);

  /**
   * The same project list, opened to SWITCH rather than to start a thread.
   *
   * The focused sidebar's project switcher opens this: with one project filling
   * the panel, picking another one is a navigation, and a palette view searches
   * and shows favicons in a way a plain select cannot. Picking a project
   * navigates to it (`projectSearchItems` runs `openProjectFromSearch`), which
   * is what makes the sidebar follow — it reads the project off the route.
   */
  useLayoutEffect(() => {
    if (openIntent?.kind !== "switch-project" || projectSearchItems.length === 0) {
      return;
    }
    clearOpenIntent();
    startOver();
    pushPaletteView({
      addonIcon: <ZedFolder className={ADDON_ICON_CLASS} />,
      groups: [
        {
          value: "projects",
          label: "Switch to project",
          items: currentProjectFirst(projectSearchItems, "project", projects),
        },
      ],
    });
  }, [clearOpenIntent, openIntent, projectSearchItems, projects, pushPaletteView, startOver]);
}
