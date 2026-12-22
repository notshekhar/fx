import {
  DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE,
  type EnvironmentIdentificationMode,
} from "@loop/contracts/settings";
import {
  resolveEnvironmentIdentificationPillLabel,
  useEnvironmentStageLabel,
} from "../../SidebarStageBackdrop";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

const ENVIRONMENT_IDENTIFICATION_LABELS: Record<EnvironmentIdentificationMode, string> = {
  artwork: "Artwork",
  pill: "Version pill",
  none: "None",
};

/** Only a build with a stage of its own (Dev, Nightly) has something to identify. */
export function EnvironmentIdentificationSetting() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const environmentStageLabel = useEnvironmentStageLabel();
  const showEnvironmentIdentification =
    resolveEnvironmentIdentificationPillLabel(environmentStageLabel) !== null;
  if (!showEnvironmentIdentification) return null;

  return (
    <SettingsRow
      {...searchableSetting("environment-identification")}
      description="Choose how Dev and Nightly environments are identified."
      resetAction={
        settings.environmentIdentificationMode !== DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE ? (
          <SettingResetButton
            label="environment identification"
            onClick={() =>
              updateSettings({
                environmentIdentificationMode: DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE,
              })
            }
          />
        ) : null
      }
      control={
        <Select
          value={settings.environmentIdentificationMode}
          onValueChange={(value) => {
            if (value === "artwork" || value === "pill" || value === "none") {
              updateSettings({ environmentIdentificationMode: value });
            }
          }}
        >
          <SelectTrigger className="w-full sm:w-40" aria-label="Environment identification">
            <SelectValue>
              {ENVIRONMENT_IDENTIFICATION_LABELS[settings.environmentIdentificationMode]}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {Object.entries(ENVIRONMENT_IDENTIFICATION_LABELS).map(([value, label]) => (
              <SelectItem hideIndicator key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}
