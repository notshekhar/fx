import { DEFAULT_UNIFIED_SETTINGS } from "@loop/contracts/settings";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

const TIMESTAMP_FORMAT_LABELS = {
  locale: "System default",
  "12-hour": "12-hour",
  "24-hour": "24-hour",
} as const;

export function TimeFormatSetting() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  return (
    <SettingsRow
      {...searchableSetting("time-format")}
      description="System default follows your browser or OS clock preference."
      resetAction={
        settings.timestampFormat !== DEFAULT_UNIFIED_SETTINGS.timestampFormat ? (
          <SettingResetButton
            label="time format"
            onClick={() =>
              updateSettings({
                timestampFormat: DEFAULT_UNIFIED_SETTINGS.timestampFormat,
              })
            }
          />
        ) : null
      }
      control={
        <Select
          value={settings.timestampFormat}
          onValueChange={(value) => {
            if (value === "locale" || value === "12-hour" || value === "24-hour") {
              updateSettings({ timestampFormat: value });
            }
          }}
        >
          <SelectTrigger className="w-full sm:w-40" aria-label="Timestamp format">
            <SelectValue>{TIMESTAMP_FORMAT_LABELS[settings.timestampFormat]}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            <SelectItem hideIndicator value="locale">
              {TIMESTAMP_FORMAT_LABELS.locale}
            </SelectItem>
            <SelectItem hideIndicator value="12-hour">
              {TIMESTAMP_FORMAT_LABELS["12-hour"]}
            </SelectItem>
            <SelectItem hideIndicator value="24-hour">
              {TIMESTAMP_FORMAT_LABELS["24-hour"]}
            </SelectItem>
          </SelectPopup>
        </Select>
      }
    />
  );
}
