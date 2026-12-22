import { useTheme } from "../../../hooks/useTheme";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { SettingResetButton, SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

const THEME_OPTIONS = [
  {
    value: "system",
    label: "System",
  },
  {
    value: "light",
    label: "Light",
  },
  {
    value: "dark",
    label: "Dark",
  },
  {
    value: "cursor-dark",
    label: "Cursor Dark",
  },
] as const;

export function ThemeSetting() {
  const { theme, setTheme } = useTheme();
  return (
    <SettingsRow
      {...searchableSetting("theme")}
      description="Choose how oren looks across the app."
      resetAction={
        theme !== "system" ? (
          <SettingResetButton label="theme" onClick={() => setTheme("system")} />
        ) : null
      }
      control={
        <Select
          value={theme}
          onValueChange={(value) => {
            const option = THEME_OPTIONS.find((candidate) => candidate.value === value);
            if (option) setTheme(option.value);
          }}
        >
          <SelectTrigger className="w-full sm:w-40" aria-label="Theme preference">
            <SelectValue>
              {THEME_OPTIONS.find((option) => option.value === theme)?.label ?? "System"}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {THEME_OPTIONS.map((option) => (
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
