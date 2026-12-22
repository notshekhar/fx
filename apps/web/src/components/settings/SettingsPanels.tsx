/**
 * The way in to the settings panels. Each panel, and each setting with more to
 * it than a switch, has its own file in `settingsPanels/`.
 */
export { AppearanceSettingsPanel } from "./settingsPanels/AppearanceSettingsPanel";
export { ArchivedThreadsPanel } from "./settingsPanels/ArchivedThreadsPanel";
export { GeneralSettingsPanel } from "./settingsPanels/GeneralSettingsPanel";
export { useSettingsRestore } from "./settingsPanels/useSettingsRestore";
