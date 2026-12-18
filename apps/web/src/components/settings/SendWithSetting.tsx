/**
 * Settings → General → Send with: which key sends a message from the input.
 */
import { DEFAULT_SUBMIT_KEY, type SubmitKey } from "@loop/contracts/settings";

import { useClientSettings, useUpdateClientSettings } from "../../hooks/useSettings";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

interface SubmitKeyOption {
  readonly value: SubmitKey;
  readonly label: string;
  readonly description: string;
}

const SUBMIT_KEY_OPTIONS: readonly [SubmitKeyOption, ...SubmitKeyOption[]] = [
  {
    value: "mod-enter",
    label: "⌘ Enter",
    description: "⌘ Enter sends. Enter starts a new line, so a long prompt never goes out half-written.",
  },
  {
    value: "enter",
    label: "Enter",
    description: "Enter sends. Shift Enter starts a new line.",
  },
];

export function SendWithSetting() {
  const submitKey = useClientSettings((settings) => settings.submitKey);
  const updateClientSettings = useUpdateClientSettings();
  const selected = SUBMIT_KEY_OPTIONS.find((option) => option.value === submitKey) ?? SUBMIT_KEY_OPTIONS[0];

  return (
    <SettingsRow
      {...searchableSetting("send-with")}
      description={selected.description}
      resetAction={
        submitKey !== DEFAULT_SUBMIT_KEY ? (
          <SettingResetButton
            label="send key"
            onClick={() => updateClientSettings({ submitKey: DEFAULT_SUBMIT_KEY })}
          />
        ) : null
      }
      control={
        <Select
          value={submitKey}
          onValueChange={(value) => {
            const next = SUBMIT_KEY_OPTIONS.find((option) => option.value === value);
            if (next) updateClientSettings({ submitKey: next.value });
          }}
        >
          <SelectTrigger aria-label="Send with" className="w-full sm:w-44">
            <SelectValue>{selected.label}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {SUBMIT_KEY_OPTIONS.map((option) => (
              <SelectItem hideIndicator key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}
