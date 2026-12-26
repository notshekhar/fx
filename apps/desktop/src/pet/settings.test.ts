import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PetSettingsStore } from "pet-engine/desktop/settings";

import { SettingsCatalog } from "../core/settingsCatalog.js";
import { openStore } from "../store/index.js";
import { petAppSettings } from "./settings.js";

let home: string;
let store: ReturnType<typeof openStore>;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "oren-pet-"));
  store = openStore(join(home, "oren.db"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

test("oren's settings tools can read and change the pet's settings, kept in oren's database", async () => {
  const options = { isDevBuild: false };
  const pet = new PetSettingsStore(store.settings, options);
  const catalog = new SettingsCatalog({ settings: store.settings, appSettings: petAppSettings(pet), agentSettingChanged: async () => {}, applyClientSetting: () => {} });
  expect(await catalog.set("pet.kind", "corgi")).toMatchObject({ scope: "oren", type: "enum", value: "corgi" });
  expect(new PetSettingsStore(store.settings, options).current.kind).toBe("corgi");
  await expect(catalog.set("pet.kind", "dragon")).rejects.toThrow("must be one of");
});
