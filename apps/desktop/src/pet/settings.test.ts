import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ANIMALS } from "../../../web/src/pet/engine/animals.js";
import { SettingsCatalog } from "../core/settingsCatalog.js";
import { openStore } from "../store/index.js";
import { PET_KINDS, PetSettingsStore } from "./settings.js";

let home: string;
let store: ReturnType<typeof openStore>;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "oren-pet-"));
  store = openStore(join(home, "oren.db"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("the pet's settings", () => {
  test("there is no pet until it is switched on, and then it lives by itself", () => {
    expect(new PetSettingsStore(store.settings, false).current).toEqual({ on: false, kind: "black", size: "medium", followsCursor: false, showsSkeleton: false });
  });

  test("a change is kept and told, and nonsense is left out", () => {
    const pet = new PetSettingsStore(store.settings, false);
    const told: unknown[] = [];
    pet.onChange((settings) => told.push(settings));
    pet.save({ kind: "fox", size: "huge", followsCursor: "yes" });
    expect(new PetSettingsStore(store.settings, false).current).toMatchObject({ kind: "fox", size: "medium", followsCursor: false });
    expect(told).toEqual([pet.current]);
  });

  test("only an oren that runs from source shows bones", () => {
    new PetSettingsStore(store.settings, true).save({ showsSkeleton: true });
    expect(new PetSettingsStore(store.settings, true).current.showsSkeleton).toBe(true);
    expect(new PetSettingsStore(store.settings, false).current.showsSkeleton).toBe(false);
  });

  test("oren's settings tools can read and change them", async () => {
    const pet = new PetSettingsStore(store.settings, false);
    const catalog = new SettingsCatalog({ settings: store.settings, appSettings: pet.asAppSettings(), agentSettingChanged: async () => {}, applyClientSetting: () => {} });
    expect(await catalog.set("pet.kind", "corgi")).toMatchObject({ scope: "oren", type: "enum", value: "corgi" });
    expect(pet.current.kind).toBe("corgi");
    await expect(catalog.set("pet.kind", "dragon")).rejects.toThrow("must be one of");
  });

  test("offers exactly the animals that can be drawn", () => {
    expect([...PET_KINDS]).toEqual(ANIMALS.map(({ id }) => id));
  });
});
