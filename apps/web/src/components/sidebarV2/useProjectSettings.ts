import type { SidebarProjectGroupingMode } from "@loop/contracts";
import { type MouseEvent as ReactMouseEvent, useCallback, useState } from "react";
import {
  deriveProjectGroupingOverrideKey,
  selectProjectGroupingSettings,
} from "../../logicalProject";
import type {
  SidebarProjectGroupMember,
  SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { useUpdateClientSettings } from "../../hooks/useSettings";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { toastManager } from "../ui/toast";
import { showCommandFailure } from "./sidebarToasts";

type GroupingSelection = SidebarProjectGroupingMode | "inherit";

/** What the settings dialog can change about one entry. */
export interface ProjectSettingsActions {
  projectGroupingSettings: ReturnType<typeof selectProjectGroupingSettings>;
  onRename: (member: SidebarProjectGroupMember, title: string) => Promise<void>;
  onGroupingChange: (member: SidebarProjectGroupMember, selection: GroupingSelection) => void;
}

/** Renaming a project entry and choosing how it is grouped. */
export function useProjectSettings(
  projectGroupingSettings: ReturnType<typeof selectProjectGroupingSettings>,
) {
  const updateProject = useAtomCommand(projectEnvironment.update, {
    reportFailure: false,
  });
  const updateSettings = useUpdateClientSettings();

  const renameProjectMember = useCallback(
    async (member: SidebarProjectGroupMember, nextTitle: string) => {
      const title = nextTitle.trim();
      if (!title) {
        toastManager.add({ type: "warning", title: "Project title cannot be empty" });
        return;
      }
      if (title === member.title) return;
      const result = await updateProject({
        environmentId: member.environmentId,
        input: { projectId: member.id, title },
      });
      if (result._tag === "Failure") showCommandFailure("Failed to rename project", result);
    },
    [updateProject],
  );

  const updateProjectGroupingPreference = useCallback(
    (member: SidebarProjectGroupMember, selection: GroupingSelection) => {
      const overrideKey = deriveProjectGroupingOverrideKey(member);
      const nextOverrides = { ...projectGroupingSettings.sidebarProjectGroupingOverrides };
      if (selection === "inherit") {
        delete nextOverrides[overrideKey];
      } else {
        nextOverrides[overrideKey] = selection;
      }
      updateSettings({ sidebarProjectGroupingOverrides: nextOverrides });
    },
    [projectGroupingSettings.sidebarProjectGroupingOverrides, updateSettings],
  );
  return { renameProjectMember, updateProjectGroupingPreference };
}

/** Which project the settings dialog is open for, and the menu it is opened from. */
export function useProjectSettingsTarget() {
  const [projectActionsTarget, setProjectActionsTarget] = useState<SidebarProjectSnapshot | null>(
    null,
  );
  const [projectScopeMenuOpen, setProjectScopeMenuOpen] = useState(false);
  const handleProjectActions = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>, projectGroup: SidebarProjectSnapshot) => {
      event.preventDefault();
      event.stopPropagation();
      setProjectScopeMenuOpen(false);
      window.requestAnimationFrame(() => setProjectActionsTarget(projectGroup));
    },
    [],
  );
  return {
    projectActionsTarget,
    setProjectActionsTarget,
    projectScopeMenuOpen,
    setProjectScopeMenuOpen,
    handleProjectActions,
  };
}
