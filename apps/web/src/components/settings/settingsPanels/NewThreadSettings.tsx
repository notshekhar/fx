import { DEFAULT_UNIFIED_SETTINGS } from "@loop/contracts/settings";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";
import { SwitchSetting } from "./SwitchSetting";

/** Where a new thread runs, and the worktree question that only applies to one answer. */
export function NewThreadSettings() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  return (
    <>
      <SettingsRow
        {...searchableSetting("new-threads")}
        description="Pick the default workspace mode for newly created draft threads."
        resetAction={
          settings.defaultThreadEnvMode !== DEFAULT_UNIFIED_SETTINGS.defaultThreadEnvMode ||
          settings.newWorktreesStartFromOrigin !==
            DEFAULT_UNIFIED_SETTINGS.newWorktreesStartFromOrigin ? (
            <SettingResetButton
              label="new threads"
              onClick={() =>
                updateSettings({
                  defaultThreadEnvMode: DEFAULT_UNIFIED_SETTINGS.defaultThreadEnvMode,
                  newWorktreesStartFromOrigin:
                    DEFAULT_UNIFIED_SETTINGS.newWorktreesStartFromOrigin,
                })
              }
            />
          ) : null
        }
        control={
          <Select
            value={settings.defaultThreadEnvMode}
            onValueChange={(value) => {
              if (value === "local" || value === "worktree") {
                updateSettings({ defaultThreadEnvMode: value });
              }
            }}
          >
            <SelectTrigger className="w-full sm:w-44" aria-label="Default thread mode">
              <SelectValue>
                {settings.defaultThreadEnvMode === "worktree" ? "New worktree" : "Local"}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              <SelectItem hideIndicator value="local">
                Local
              </SelectItem>
              <SelectItem hideIndicator value="worktree">
                New worktree
              </SelectItem>
            </SelectPopup>
          </Select>
        }
      />

      {settings.defaultThreadEnvMode === "worktree" ? (
        <SwitchSetting
          className="bg-muted/20 sm:pl-9"
          title={searchableSetting("start-from-origin").title}
          setting="newWorktreesStartFromOrigin"
          description="Creates the worktree from the latest matching branch on origin instead of your local branch."
          resetLabel="new worktrees start from origin"
          switchLabel="Start new worktrees from origin by default"
        />
      ) : null}
    </>
  );
}
