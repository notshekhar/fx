import { SettingsPageContainer, SettingsSection } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";
import { SwitchSetting } from "./SwitchSetting";
import { ProjectGroupingSetting } from "./ProjectGroupingSetting";
import { TimeFormatSetting } from "./TimeFormatSetting";
import { NewThreadSettings } from "./NewThreadSettings";
import { AddProjectDirectorySetting } from "./AddProjectDirectorySetting";
import { TextGenerationModelSetting } from "./TextGenerationModelSetting";
import { BackgroundActivitySetting } from "./BackgroundActivitySetting";
import { AboutSection } from "./AboutSection";

export function GeneralSettingsPanel() {
  return (
    <SettingsPageContainer>
      <SettingsSection title="General">
        <ProjectGroupingSetting />
        <TimeFormatSetting />
        <SwitchSetting
          {...searchableSetting("hide-whitespace-changes")}
          setting="diffIgnoreWhitespace"
          description="Set whether the diff panel ignores whitespace-only edits by default."
          resetLabel="diff whitespace changes"
          switchLabel="Hide whitespace changes by default"
        />
        <SwitchSetting
          {...searchableSetting("assistant-output")}
          setting="enableAssistantStreaming"
          description="Show token-by-token output while a response is in progress."
          resetLabel="assistant output"
          switchLabel="Stream assistant messages"
        />
        <SwitchSetting
          {...searchableSetting("provider-update-checks")}
          setting="enableProviderUpdateChecks"
          description="Check installed provider CLIs for newer available versions."
          resetLabel="provider update checks"
          switchLabel="Check provider versions"
        />
        <BackgroundActivitySetting />
        <SwitchSetting
          {...searchableSetting("auto-open-task-panel")}
          setting="autoOpenPlanSidebar"
          description="Open the right-side plan and task panel automatically when steps appear."
          resetLabel="auto-open task panel"
          switchLabel="Open the task panel automatically"
        />
        <NewThreadSettings />
        <AddProjectDirectorySetting />
        <SwitchSetting
          {...searchableSetting("archive-confirmation")}
          setting="confirmThreadArchive"
          description="Require a second click on the inline archive action before a thread is archived."
          resetLabel="archive confirmation"
          switchLabel="Confirm thread archiving"
        />
        <SwitchSetting
          {...searchableSetting("delete-confirmation")}
          setting="confirmThreadDelete"
          description="Ask before deleting a thread and its chat history."
          resetLabel="delete confirmation"
          switchLabel="Confirm thread deletion"
        />
        <TextGenerationModelSetting />
      </SettingsSection>
      <AboutSection />
    </SettingsPageContainer>
  );
}
