/**
 * Settings → Agents: the agent-level settings fx offers. fx has no tools of
 * its own, so these are the agents' own switches — compaction, for now —
 * passed to each agent the way it reads them (see fx core's agentSettings.ts).
 */
import { useAgentSettings } from "../../loop/agentAccount";
import { Switch } from "../ui/switch";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";

export function AgentSettingsPanel() {
  const { settings, set } = useAgentSettings();

  return (
    <SettingsPageContainer>
      <SettingsSection id="compaction" title="Compaction">
        {settings.map((setting) => (
          <SettingsRow
            control={
              <Switch
                aria-label={setting.label}
                checked={setting.value}
                onCheckedChange={(checked) => void set(setting.key, Boolean(checked))}
              />
            }
            description={setting.description}
            key={setting.key}
            title={setting.label}
          />
        ))}
      </SettingsSection>
    </SettingsPageContainer>
  );
}
