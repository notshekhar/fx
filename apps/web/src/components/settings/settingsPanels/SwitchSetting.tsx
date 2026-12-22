import { DEFAULT_UNIFIED_SETTINGS } from "@loop/contracts/settings";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { Switch } from "../../ui/switch";
import { SettingResetButton, SettingsRow } from "../settingsLayout";

/** The settings that are a plain on/off with a default to go back to. */
type SwitchSettingKey =
  | "autoOpenPlanSidebar"
  | "confirmThreadArchive"
  | "confirmThreadDelete"
  | "diffIgnoreWhitespace"
  | "enableAssistantStreaming"
  | "enableProviderUpdateChecks"
  | "newWorktreesStartFromOrigin"
  | "wordWrap";

/** One on/off setting: its row, its switch, and a reset while it is off default. */
export function SwitchSetting({
  setting,
  resetLabel,
  switchLabel,
  ...row
}: {
  readonly setting: SwitchSettingKey;
  readonly id?: string;
  readonly title: string;
  readonly description: string;
  readonly className?: string;
  /** Completes "Reset … to default". */
  readonly resetLabel: string;
  readonly switchLabel: string;
}) {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  return (
    <SettingsRow
      {...row}
      resetAction={
        settings[setting] !== DEFAULT_UNIFIED_SETTINGS[setting] ? (
          <SettingResetButton
            label={resetLabel}
            onClick={() => updateSettings({ [setting]: DEFAULT_UNIFIED_SETTINGS[setting] })}
          />
        ) : null
      }
      control={
        <Switch
          checked={settings[setting]}
          onCheckedChange={(checked) => updateSettings({ [setting]: Boolean(checked) })}
          aria-label={switchLabel}
        />
      }
    />
  );
}
