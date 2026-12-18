import { DEFAULT_CLIENT_SETTINGS } from "@loop/contracts/settings";
import * as Schema from "effect/Schema";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  applyWindowSetting,
  clientSettingRequest,
  describeWindowSettings,
  settingTypeOf,
  type WindowSettingsState,
  type WindowSettingsWriters,
} from "./windowSettings";

const state: WindowSettingsState = {
  client: DEFAULT_CLIENT_SETTINGS,
  theme: "system",
  interfaceScale: 0.9,
  canvasZoom: 1.25,
};

function fakeWriters() {
  return {
    updateClient: vi.fn(),
    setTheme: vi.fn(),
    setInterfaceScale: vi.fn(),
    setCanvasZoom: vi.fn(),
  } satisfies WindowSettingsWriters;
}

function described(key: string) {
  return describeWindowSettings(state).find((setting) => setting.key === key);
}

describe("settingTypeOf", () => {
  it("reads the settings tool's type from a schema", () => {
    expect(settingTypeOf(Schema.Boolean)).toEqual({ type: "boolean" });
    expect(settingTypeOf(Schema.Int)).toEqual({ type: "number" });
    expect(settingTypeOf(Schema.String)).toEqual({ type: "string" });
    expect(settingTypeOf(Schema.Literals(["a", "b"]))).toEqual({ type: "enum", options: ["a", "b"] });
  });
});

describe("describeWindowSettings", () => {
  it("reports each setting with its type, options and current value", () => {
    expect(described("theme")).toMatchObject({
      type: "enum",
      options: ["light", "dark", "system", "cursor-dark"],
      value: "system",
    });
    expect(described("glassOpacity")).toMatchObject({ type: "number", value: DEFAULT_CLIENT_SETTINGS.glassOpacity });
    expect(described("wordWrap")).toMatchObject({ type: "boolean", value: DEFAULT_CLIENT_SETTINGS.wordWrap });
    expect(described("profileAvatar")?.options).toContain("custom");
  });

  it("offers zooms as the sizes the window has, as strings", () => {
    expect(described("interfaceSize")).toMatchObject({ type: "enum", options: ["1", "0.9", "0.8", "0.75", "0.67"], value: "0.9" });
    expect(described("conversationZoom")).toMatchObject({ type: "enum", value: "1.25" });
  });

  it("gives every setting a description and leaves internal ones out", () => {
    const settings = describeWindowSettings(state);
    expect(settings.every((setting) => setting.description.length > 0)).toBe(true);
    const keys = settings.map((setting) => setting.key);
    expect(keys).not.toContain("favorites");
    expect(keys).not.toContain("providerModelPreferences");
    expect(keys).not.toContain("sidebarV2Enabled");
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("applyWindowSetting", () => {
  it("writes a client setting through the client-settings update", () => {
    const writers = fakeWriters();
    expect(applyWindowSetting("sidebarStyle", "projects", writers)).toBe(true);
    expect(writers.updateClient).toHaveBeenCalledWith({ sidebarStyle: "projects" });
  });

  it("writes theme and zooms through their own setters", () => {
    const writers = fakeWriters();
    applyWindowSetting("theme", "dark", writers);
    applyWindowSetting("interfaceSize", "0.8", writers);
    applyWindowSetting("conversationZoom", "1.5", writers);
    expect(writers.setTheme).toHaveBeenCalledWith("dark");
    expect(writers.setInterfaceScale).toHaveBeenCalledWith(0.8);
    expect(writers.setCanvasZoom).toHaveBeenCalledWith(1.5);
  });

  it("refuses what the schema refuses, and unknown keys", () => {
    const writers = fakeWriters();
    expect(applyWindowSetting("glassOpacity", 10, writers)).toBe(false);
    expect(applyWindowSetting("glassOpacity", 55.5, writers)).toBe(false);
    expect(applyWindowSetting("theme", "neon", writers)).toBe(false);
    expect(applyWindowSetting("favorites", [], writers)).toBe(false);
    expect(writers.updateClient).not.toHaveBeenCalled();
    expect(writers.setTheme).not.toHaveBeenCalled();
    expect(applyWindowSetting("glassOpacity", 60, writers)).toBe(true);
    expect(writers.updateClient).toHaveBeenCalledWith({ glassOpacity: 60 });
  });
});

describe("clientSettingRequest", () => {
  it("reads a client-setting part and ignores every other part", () => {
    expect(clientSettingRequest({ type: "client-setting", data: { key: "wordWrap", value: false } })).toEqual({
      key: "wordWrap",
      value: false,
    });
    expect(clientSettingRequest({ type: "agents", data: { key: "wordWrap" } })).toBeNull();
    expect(clientSettingRequest({ type: "client-setting", data: null })).toBeNull();
    expect(clientSettingRequest(undefined)).toBeNull();
  });
});
