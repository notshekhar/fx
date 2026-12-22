import type { CSSProperties } from "react";
import {
  DEFAULT_UNIFIED_SETTINGS,
  MAX_GLASS_OPACITY,
  MIN_GLASS_OPACITY,
} from "@loop/contracts/settings";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

export function GlassOpacitySetting() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const glassOpacityRatio =
    (settings.glassOpacity - MIN_GLASS_OPACITY) / (MAX_GLASS_OPACITY - MIN_GLASS_OPACITY);
  const glassOpacitySliderStyle = {
    "--glass-slider-progress": `${glassOpacityRatio * 100}%`,
    "--glass-slider-fill-offset": `${0.5 - glassOpacityRatio}rem`,
  } as CSSProperties;

  return (
    <SettingsRow
      {...searchableSetting("setting-glass-opacity")}
      description="Control how transparent glass surfaces are. Higher values make menus, dialogs, and the composer more solid."
      resetAction={
        settings.glassOpacity !== DEFAULT_UNIFIED_SETTINGS.glassOpacity ? (
          <SettingResetButton
            label="glass opacity"
            onClick={() =>
              updateSettings({ glassOpacity: DEFAULT_UNIFIED_SETTINGS.glassOpacity })
            }
          />
        ) : null
      }
      control={
        <div className="flex w-full items-center gap-3 sm:w-52">
          <output
            className="min-w-12 rounded-md bg-muted px-2 py-1 text-center font-mono text-xs font-medium tabular-nums text-foreground"
            htmlFor="glass-opacity"
          >
            {settings.glassOpacity}%
          </output>
          <input
            aria-label="Glass opacity"
            className="glass-opacity-slider min-w-0 flex-1"
            id="glass-opacity"
            max={MAX_GLASS_OPACITY}
            min={MIN_GLASS_OPACITY}
            onChange={(event) => {
              const glassOpacity = Number(event.currentTarget.value);
              if (
                Number.isInteger(glassOpacity) &&
                glassOpacity >= MIN_GLASS_OPACITY &&
                glassOpacity <= MAX_GLASS_OPACITY
              ) {
                updateSettings({ glassOpacity });
              }
            }}
            step={5}
            style={glassOpacitySliderStyle}
            type="range"
            value={settings.glassOpacity}
          />
        </div>
      }
    />
  );
}
