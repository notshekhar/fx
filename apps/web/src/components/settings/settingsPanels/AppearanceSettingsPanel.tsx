import { SettingsPageContainer, SettingsSection } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";
import { SwitchSetting } from "./SwitchSetting";
import { ThemeSetting } from "./ThemeSetting";
import { GlassOpacitySetting } from "./GlassOpacitySetting";
import { EnvironmentIdentificationSetting } from "./EnvironmentIdentificationSetting";
import { ProfilePictureSettings } from "./ProfilePictureSettings";
import { SidebarStyleSetting } from "./SidebarStyleSetting";
import { InterfaceSizeSetting } from "./InterfaceSizeSetting";

export function AppearanceSettingsPanel() {
  return (
    <SettingsPageContainer>
      <SettingsSection id="appearance" title="Appearance">
        <ThemeSetting />
        <GlassOpacitySetting />
        <EnvironmentIdentificationSetting />
        <ProfilePictureSettings />
        <SwitchSetting
          {...searchableSetting("word-wrap")}
          setting="wordWrap"
          description="Wrap long lines in code blocks, tables, diffs, and file previews by default."
          resetLabel="word wrapping"
          switchLabel="Wrap code, tables, diffs, and file previews by default"
        />
        <SidebarStyleSetting />
        <InterfaceSizeSetting />
      </SettingsSection>
    </SettingsPageContainer>
  );
}
