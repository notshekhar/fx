import { useRef } from "react";
import type { SidebarProjectGroupingMode } from "@loop/contracts";
import { DEFAULT_UNIFIED_SETTINGS } from "@loop/contracts/settings";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { Switch } from "../../ui/switch";
import {
  isProjectGroupingEnabled,
  projectGroupingModeFromToggle,
  readLastEnabledProjectGroupingMode,
  rememberEnabledProjectGroupingMode,
} from "../SettingsPanels.logic";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

export function ProjectGroupingSetting() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const lastEnabledProjectGroupingMode = useRef<SidebarProjectGroupingMode>(
    readLastEnabledProjectGroupingMode(),
  );

  return (
    <SettingsRow
      {...searchableSetting("project-grouping")}
      description="Combine matching repositories across environments."
      resetAction={
        settings.sidebarProjectGroupingMode !==
        DEFAULT_UNIFIED_SETTINGS.sidebarProjectGroupingMode ? (
          <SettingResetButton
            label="project grouping"
            onClick={() =>
              updateSettings({
                sidebarProjectGroupingMode: DEFAULT_UNIFIED_SETTINGS.sidebarProjectGroupingMode,
              })
            }
          />
        ) : null
      }
      control={
        <Switch
          checked={isProjectGroupingEnabled(settings.sidebarProjectGroupingMode)}
          onCheckedChange={(checked) => {
            if (!checked && settings.sidebarProjectGroupingMode !== "separate") {
              lastEnabledProjectGroupingMode.current = settings.sidebarProjectGroupingMode;
              rememberEnabledProjectGroupingMode(settings.sidebarProjectGroupingMode);
            }
            updateSettings({
              sidebarProjectGroupingMode: projectGroupingModeFromToggle(
                checked,
                lastEnabledProjectGroupingMode.current,
              ),
            });
          }}
          aria-label="Project grouping"
        />
      }
    />
  );
}
