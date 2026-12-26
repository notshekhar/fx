import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PetSettingsStore } from "pet-engine/desktop/settings";

import { AT_FIRST, SettingsFile } from "./settingsFile";

let home: string;
let path: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "zoomies-"));
  path = join(home, "in", "settings.json");
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const OPTIONS = { isDevBuild: false, atFirst: AT_FIRST };

test("the pet is there from the first start, and what is changed is there on the next one", () => {
  const first = new SettingsFile(path);
  expect(first.isNew).toBe(true);
  const settings = new PetSettingsStore(first, OPTIONS);
  expect(settings.current).toMatchObject({ on: true, hears: true });
  settings.save({ kind: "corgi", on: false, hears: false });

  const next = new SettingsFile(path);
  expect(next.isNew).toBe(false);
  expect(new PetSettingsStore(next, OPTIONS).current).toMatchObject({ kind: "corgi", on: false, hears: false });
  expect(readdirSync(join(home, "in"))).toEqual(["settings.json"]);
});

test("the second start is not a first one, though nothing was changed", () => {
  expect(new SettingsFile(path).isNew).toBe(true);
  expect(new SettingsFile(path).isNew).toBe(false);
});

test("a broken file gives the usual pet", () => {
  for (const broken of ["{ half", "[]", "null"]) {
    const file = join(home, "broken.json");
    writeFileSync(file, broken);
    expect(new PetSettingsStore(new SettingsFile(file), OPTIONS).current).toMatchObject({ on: true, kind: "black" });
  }
});
