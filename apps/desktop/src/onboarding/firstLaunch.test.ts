import { expect, test } from "bun:test";

import { openStore } from "../store/index.js";
import { isFirstLaunch, noteOnboarded } from "./firstLaunch.js";

test("the story is told until it has been finished once", () => {
  const store = openStore(":memory:");
  expect(isFirstLaunch(store)).toBe(true);
  noteOnboarded(store);
  expect(isFirstLaunch(store)).toBe(false);
});

test("somebody who already has threads is never shown it", () => {
  const store = openStore(":memory:");
  store.sessions.create({ id: "one", cwd: "/code/atlas", provider: "claude-code", model: "default" });
  expect(isFirstLaunch(store)).toBe(false);
});
