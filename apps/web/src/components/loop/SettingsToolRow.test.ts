import { describe, expect, it } from "vite-plus/test";

import { settingsOf, shownValue } from "./SettingsToolRow";

describe("reading fx's settings tools", () => {
  it("reads a settings_get answer as its settings", () => {
    const output = JSON.stringify([
      { key: "theme", scope: "window", type: "enum", value: "dark" },
      { key: "claude.autoCompact", scope: "fx", type: "boolean", value: true },
    ]);
    expect(settingsOf(output)).toEqual([
      { key: "theme", value: "dark" },
      { key: "claude.autoCompact", value: true },
    ]);
  });

  it("reads a settings_set answer as one change, with what it was", () => {
    const output = "```json\n" + JSON.stringify({ key: "theme", value: "dark", previous: "system" }) + "\n```";
    expect(settingsOf(output)).toEqual([{ key: "theme", value: "dark", previous: "system" }]);
  });

  it("says nothing for an answer that isn't settings", () => {
    expect(settingsOf("Unknown setting: x")).toEqual([]);
    expect(settingsOf(undefined)).toEqual([]);
  });

  it("shows a switch as on/off and an empty value as a dash", () => {
    expect(shownValue(true)).toBe("on");
    expect(shownValue(false)).toBe("off");
    expect(shownValue(80)).toBe("80");
    expect(shownValue(undefined)).toBe("—");
  });
});
