import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openStore, type Store } from "../store/index.js";
import { settingsKey } from "./agentOptions.js";
import { subthreadChoice } from "./subthreadChoices.js";

const opened: { store: Store; dir: string }[] = [];
afterEach(() => {
  for (const { store, dir } of opened.splice(0)) {
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A parent on claude-code/opus at medium effort, whose agent offers opus and haiku at low/medium/high. */
function parentWithOptions() {
  const dir = mkdtempSync(join(tmpdir(), "oren-choices-"));
  const store = openStore(join(dir, "oren.db"));
  opened.push({ store, dir });
  store.settings.set(settingsKey("claude-code"), [
    { id: "model", name: "Model", category: "model", type: "select", currentValue: "opus", options: [{ value: "opus", name: "Opus" }, { value: "haiku", name: "Haiku" }] },
    { id: "effort", name: "Effort", category: "thought_level", type: "select", currentValue: "medium", options: ["low", "medium", "high"].map((value) => ({ value, name: value })) },
  ]);
  const parent = store.sessions.create({ id: "p", cwd: "/w", provider: "claude-code", model: "opus" });
  store.sessions.setChoices("p", { model: "claude-code/opus", options: [{ id: "reasoningEffort", value: "medium" }] });
  return { store, parent: store.sessions.get(parent.id)! };
}

describe("a subthread's model and effort", () => {
  test("default to the parent's own", () => {
    const { store, parent } = parentWithOptions();
    expect(subthreadChoice(store, parent, {})).toEqual({ model: "claude-code/opus", effort: "medium" });
  });

  test("take any of the agent's models and efforts", () => {
    const { store, parent } = parentWithOptions();
    expect(subthreadChoice(store, parent, { model: "claude-code/haiku", effort: "high" })).toEqual({ model: "claude-code/haiku", effort: "high" });
  });

  test("refuse an effort the agent doesn't offer, naming the ones it does", () => {
    const { store, parent } = parentWithOptions();
    expect(() => subthreadChoice(store, parent, { effort: "max" })).toThrow('no effort "max"; it offers: low, medium, high');
  });
});
