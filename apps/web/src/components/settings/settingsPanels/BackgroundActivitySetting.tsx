import { InfoIcon, SettingsIcon } from "lucide-react";
import { useState } from "react";
import type { BackgroundActivityProfile } from "@loop/contracts";
import { DEFAULT_UNIFIED_SETTINGS, type UnifiedSettings } from "@loop/contracts/settings";
import { resolveServerBackgroundActivitySettings } from "@loop/shared/backgroundActivitySettings";
import * as Equal from "effect/Equal";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { Button } from "../../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { resolveBackgroundActivityProfileOption } from "../SettingsPanels.logic";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import {
  BACKGROUND_ACTIVITY_PROFILE_LABELS,
  resetBackgroundActivitySettings,
} from "./backgroundActivity";
import { BackgroundActivityAdvancedDialog } from "./BackgroundActivityAdvancedDialog";

type BackgroundActivityProfileOption = BackgroundActivityProfile | "advanced";

const BACKGROUND_ACTIVITY_PROFILE_OPTION_LABELS: Record<BackgroundActivityProfileOption, string> = {
  ...BACKGROUND_ACTIVITY_PROFILE_LABELS,
  advanced: "Advanced",
};

const BACKGROUND_ACTIVITY_PROFILE_DESCRIPTIONS: Record<BackgroundActivityProfile, string> = {
  balanced:
    "Pauses background probes when clients are idle, the host is locked, or low power mode is active.",
  performance: "Allows scoped background probes while any subscribed client remains connected.",
  "battery-saver": "Also pauses background probes when the host or client is on battery.",
};

const ADVANCED_BACKGROUND_ACTIVITY_DESCRIPTION =
  "Uses custom background intervals with the selected shared power policy.";

function backgroundActivityProfileSettings(profile: BackgroundActivityProfile) {
  return {
    backgroundActivity: {
      schemaVersion: 1 as const,
      profile,
      overrides: {},
    },
  };
}

function PolicyTooltip({ children }: { readonly children: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className="inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
            aria-label="Background policy details"
          >
            <InfoIcon className="size-3.5" />
          </button>
        }
      />
      <TooltipPopup side="top" className="max-w-72">
        {children}
      </TooltipPopup>
    </Tooltip>
  );
}

function backgroundActivityDescription(settings: UnifiedSettings): string {
  const { profile } = resolveServerBackgroundActivitySettings(settings);
  return resolveBackgroundActivityProfileOption(settings) === "advanced"
    ? `${ADVANCED_BACKGROUND_ACTIVITY_DESCRIPTION} Current shared policy: ${
        BACKGROUND_ACTIVITY_PROFILE_LABELS[profile]
      }.`
    : BACKGROUND_ACTIVITY_PROFILE_DESCRIPTIONS[profile];
}

function BackgroundActivityProfileSelect({
  profileOption,
  onConfigure,
}: {
  readonly profileOption: BackgroundActivityProfileOption;
  readonly onConfigure: () => void;
}) {
  const updateSettings = useUpdatePrimarySettings();
  return (
    <Select
      value={profileOption}
      onValueChange={(value) => {
        if (value === "advanced") {
          onConfigure();
          return;
        }
        if (
          value === "balanced" ||
          value === "performance" ||
          value === "battery-saver"
        ) {
          updateSettings(backgroundActivityProfileSettings(value));
        }
      }}
    >
      <SelectTrigger className="w-full sm:w-40" aria-label="Background activity profile">
        <SelectValue>
          {BACKGROUND_ACTIVITY_PROFILE_OPTION_LABELS[profileOption]}
        </SelectValue>
      </SelectTrigger>
      <SelectPopup align="end" alignItemWithTrigger={false}>
        <SelectItem hideIndicator value="balanced">
          {BACKGROUND_ACTIVITY_PROFILE_LABELS.balanced}
        </SelectItem>
        <SelectItem hideIndicator value="performance">
          {BACKGROUND_ACTIVITY_PROFILE_LABELS.performance}
        </SelectItem>
        <SelectItem hideIndicator value="battery-saver">
          {BACKGROUND_ACTIVITY_PROFILE_LABELS["battery-saver"]}
        </SelectItem>
        <SelectItem hideIndicator value="advanced">
          {BACKGROUND_ACTIVITY_PROFILE_OPTION_LABELS.advanced}
        </SelectItem>
      </SelectPopup>
    </Select>
  );
}

function ConfigureButton({ onClick }: { readonly onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Configure advanced background activity"
            onClick={onClick}
          >
            <SettingsIcon className="size-4" />
          </Button>
        }
      />
      <TooltipPopup side="top">Configure background activity</TooltipPopup>
    </Tooltip>
  );
}

export function BackgroundActivitySetting() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const [backgroundActivityDialogOpen, setBackgroundActivityDialogOpen] = useState(false);
  const backgroundActivityProfileOption = resolveBackgroundActivityProfileOption(settings);
  const canResetBackgroundActivity = !Equal.equals(
    settings.backgroundActivity,
    DEFAULT_UNIFIED_SETTINGS.backgroundActivity,
  );

  return (
    <SettingsRow
      title={
        <span className="inline-flex items-center gap-1.5">
          Background activity
          <PolicyTooltip>
            This shared policy gates background work such as Git refreshes and provider health
            probes after their individual intervals elapse.
          </PolicyTooltip>
        </span>
      }
      description={backgroundActivityDescription(settings)}
      resetAction={
        canResetBackgroundActivity ? (
          <SettingResetButton
            label="background activity"
            onClick={() => updateSettings(resetBackgroundActivitySettings())}
          />
        ) : null
      }
      control={
        <>
          <BackgroundActivityProfileSelect
            profileOption={backgroundActivityProfileOption}
            onConfigure={() => setBackgroundActivityDialogOpen(true)}
          />
          {backgroundActivityProfileOption === "advanced" ? (
            <ConfigureButton onClick={() => setBackgroundActivityDialogOpen(true)} />
          ) : null}
          <BackgroundActivityAdvancedDialog
            open={backgroundActivityDialogOpen}
            onOpenChange={setBackgroundActivityDialogOpen}
          />
        </>
      }
    />
  );
}
