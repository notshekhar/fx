import { useNavigate } from "@tanstack/react-router";
import {
  FileSearchIcon,
  FolderPlusIcon,
  RefreshCwIcon,
  SettingsIcon,
  SquarePenIcon,
  TerminalSquareIcon,
  TextSearchIcon,
} from "lucide-react";
import { APP_VERSION } from "../../branding";
import { useDesktopUpdateCheck } from "../useDesktopUpdateCheck";
import { startNewThreadFromContext } from "../../lib/chatThreadActions";
import { loopPty } from "../../loop/transport";
import { dispatchTerminalAction } from "../../terminal/terminalActionBus";
import {
  ADDON_ICON_CLASS,
  type CommandPaletteActionItem,
  type CommandPaletteSubmenuItem,
  ITEM_ICON_CLASS,
  type SearchOverlayMode,
} from "../CommandPalette.logic";
import type { PaletteData } from "./usePaletteData";
import type { PaletteProjects } from "./usePaletteProjects";
import type { AddProjectTarget } from "./useAddProjectTarget";
import type { ProjectItems } from "./useProjectItems";
import type { AddProjectSources } from "./useAddProjectSources";

type PaletteItems = Array<CommandPaletteActionItem | CommandPaletteSubmenuItem>;

function newThreadItems({
  data,
  projects,
  projectThreadItems,
}: {
  data: PaletteData;
  projects: PaletteProjects;
  projectThreadItems: ProjectItems["projectThreadItems"];
}): PaletteItems {
  if (data.projects.length === 0) return [];
  const { activeDraftThread, activeThread, defaultProjectRef, handleNewThread } = data;
  const { currentProjectId, projectPickerEntries, projectTitleById } = projects;
  const actionItems: PaletteItems = [];
  const activeProjectTitle =
    projectPickerEntries.find((entry) => entry.isPreferred)?.group.displayName ??
    (currentProjectId ? (projectTitleById.get(currentProjectId) ?? null) : null);

  if (activeProjectTitle) {
    actionItems.push({
      kind: "action",
      value: "action:new-thread",
      searchTerms: ["new thread", "chat", "create", "draft"],
      title: (
        <>
          New thread in <span className="font-semibold">{activeProjectTitle}</span>
        </>
      ),
      icon: <SquarePenIcon className={ITEM_ICON_CLASS} />,
      shortcutCommand: "chat.new",
      run: async () => {
        await startNewThreadFromContext({
          activeDraftThread,
          activeThread: activeThread ?? undefined,
          defaultProjectRef,
          handleNewThread,
        });
      },
    });
  }

  actionItems.push({
    kind: "submenu",
    value: "action:new-thread-in",
    searchTerms: ["new thread", "project", "pick", "choose", "select"],
    title: "New thread in...",
    icon: <SquarePenIcon className={ITEM_ICON_CLASS} />,
    addonIcon: <SquarePenIcon className={ADDON_ICON_CLASS} />,
    groups: [{ value: "projects", label: "Projects", items: projectThreadItems }],
  });
  return actionItems;
}

function searchItems(openOverlayMode: (mode: SearchOverlayMode) => void): PaletteItems {
  return [
    {
      kind: "action",
      value: "action:open-file-picker",
      searchTerms: ["go to file", "open file", "file picker", "find file", "quick open"],
      title: "Go to file",
      icon: <FileSearchIcon className={ITEM_ICON_CLASS} />,
      keepOpen: true,
      shortcutCommand: "filePicker.toggle",
      run: async () => {
        openOverlayMode("files");
      },
    },
    {
      kind: "action",
      value: "action:search-project-contents",
      searchTerms: ["search project", "find in files", "grep", "content search", "text search"],
      title: "Search project contents",
      icon: <TextSearchIcon className={ITEM_ICON_CLASS} />,
      keepOpen: true,
      shortcutCommand: "projectSearch.toggle",
      run: async () => {
        openOverlayMode("content");
      },
    },
  ];
}

function terminalItem(): CommandPaletteActionItem {
  return {
    kind: "action",
    value: "action:new-terminal",
    searchTerms: ["new terminal", "terminal", "shell", "console", "command line", "pty"],
    title: "New terminal",
    disabled: loopPty() === null,
    icon: <TerminalSquareIcon className={ITEM_ICON_CLASS} />,
    run: async () => {
      dispatchTerminalAction("new");
    },
  };
}

function addProjectItems({
  target,
  sources,
}: {
  target: AddProjectTarget;
  sources: AddProjectSources;
}): PaletteItems {
  const { defaultAddProjectEnvironmentId, wslAddProjectEnvironmentOption } = target;
  const actionItems: PaletteItems = [];
  actionItems.push({
    kind: "action",
    value: "action:add-project",
    searchTerms: [
      "add project",
      "folder",
      "directory",
      "browse",
      "clone",
      "remote",
      "repository",
      "repo",
      "git",
      "github",
      "gitlab",
      "bitbucket",
      "azure",
      "devops",
      "url",
      "environment",
    ],
    title: "Add project",
    disabled: defaultAddProjectEnvironmentId === null,
    icon: <FolderPlusIcon className={ITEM_ICON_CLASS} />,
    keepOpen: true,
    run: async () => {
      sources.openAddProjectFlow();
    },
  });

  if (wslAddProjectEnvironmentOption) {
    actionItems.push({
      kind: "action",
      value: "action:add-project:wsl-folder",
      searchTerms: ["add project", "open", "wsl", "linux", "folder", "directory"],
      title: "Open WSL folder",
      description: wslAddProjectEnvironmentOption.label,
      icon: <FolderPlusIcon className={ITEM_ICON_CLASS} />,
      keepOpen: true,
      run: async () => {
        await sources.sourceActions.browse(wslAddProjectEnvironmentOption.environmentId);
      },
    });
  }
  return actionItems;
}

function updateItem(
  updateCheck: ReturnType<typeof useDesktopUpdateCheck>,
): CommandPaletteActionItem {
  return {
    kind: "action",
    value: "action:check-for-updates",
    // "upgrade" and "version" are what people search when they want this but
    // do not know the app calls it a check.
    searchTerms: ["check for updates", "update", "upgrade", "new version", "version", "release"],
    title: "Check for updates",
    description: `Currently on ${APP_VERSION}`,
    disabled: updateCheck.busy,
    icon: <RefreshCwIcon className={ITEM_ICON_CLASS} />,
    run: async () => {
      updateCheck.run();
    },
  };
}

/** The commands the root of the palette offers. */
export function usePaletteActionItems({
  data,
  projects,
  target,
  sources,
  projectThreadItems,
  openOverlayMode,
}: {
  data: PaletteData;
  projects: PaletteProjects;
  target: AddProjectTarget;
  sources: AddProjectSources;
  projectThreadItems: ProjectItems["projectThreadItems"];
  openOverlayMode: (mode: SearchOverlayMode) => void;
}): PaletteItems {
  // Whether a terminal can open is asked of the shell, not of React, so it is
  // asked again on every render.
  "use no memo";
  const navigate = useNavigate();
  const updateCheck = useDesktopUpdateCheck();
  return [
    ...newThreadItems({ data, projects, projectThreadItems }),
    ...searchItems(openOverlayMode),
    // Terminals belong to a thread and start in its project folder, so the
    // action only exists while one is open.
    ...(projects.currentProjectId !== null ? [terminalItem()] : []),
    ...addProjectItems({ target, sources }),
    {
      kind: "action",
      value: "action:settings",
      searchTerms: ["settings", "preferences", "configuration", "keybindings"],
      title: "Open settings",
      icon: <SettingsIcon className={ITEM_ICON_CLASS} />,
      shortcutCommand: "settings.open",
      run: async () => {
        await navigate({ to: "/settings" });
      },
    },
    // Desktop only: `available` is false in the browser build and in a dev run
    // out of the repo, neither of which can replace the install.
    ...(updateCheck.available ? [updateItem(updateCheck)] : []),
  ];
}
