import { DEFAULT_UNIFIED_SETTINGS } from "@loop/contracts/settings";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { DraftInput } from "../../ui/draft-input";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

export function AddProjectDirectorySetting() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  return (
    <SettingsRow
      {...searchableSetting("add-project-starts-in")}
      description='Leave empty to use "~/" when the Add Project browser opens.'
      resetAction={
        settings.addProjectBaseDirectory !==
        DEFAULT_UNIFIED_SETTINGS.addProjectBaseDirectory ? (
          <SettingResetButton
            label="add project base directory"
            onClick={() =>
              updateSettings({
                addProjectBaseDirectory: DEFAULT_UNIFIED_SETTINGS.addProjectBaseDirectory,
              })
            }
          />
        ) : null
      }
      control={
        <DraftInput
          className="w-full sm:w-72"
          value={settings.addProjectBaseDirectory}
          onCommit={(next) => updateSettings({ addProjectBaseDirectory: next })}
          placeholder="~/"
          spellCheck={false}
          aria-label="Add project base directory"
        />
      }
    />
  );
}
