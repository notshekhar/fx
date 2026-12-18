import type { SessionConfigOption } from "@agentclientprotocol/sdk";
import { describe, expect, test } from "bun:test";

import { catalogModels, changesFor } from "./agentOptions.js";
import { agentSpec } from "../agents/registry.js";

function select(id: string, category: string, currentValue: string, values: [string, string][]): SessionConfigOption {
  return {
    id,
    name: id,
    category,
    type: "select",
    currentValue,
    options: values.map(([value, name]) => ({ value, name })),
  } as SessionConfigOption;
}

const codex = [
  select("model", "model", "gpt", [["gpt", "GPT"]]),
  select("reasoning_effort", "thought_level", "medium", [
    ["low", "Low"],
    ["medium", "Medium"],
    ["high", "High"],
    ["max", "Max"],
    ["ultra", "Ultra"],
  ]),
  select("fast-mode", "speed", "off", [
    ["off", "Standard"],
    ["fast", "Fast"],
  ]),
];

const claude = [
  select("model", "model", "opus", [["opus", "Opus"]]),
  select("effort", "thought_level", "medium", [
    ["default", "Default"],
    ["low", "Low"],
    ["max", "Max"],
  ]),
  select("fast", "speed", "off", [
    ["off", "Off"],
    ["on", "On"],
  ]),
];

describe("changesFor", () => {
  test("an agent's own level goes through as-is", () => {
    expect(changesFor(codex, { model: "gpt", thinking: "ultra" })).toEqual([
      { configId: "reasoning_effort", value: "ultra" },
    ]);
    expect(changesFor(claude, { model: "opus", thinking: "max" })).toEqual([{ configId: "effort", value: "max" }]);
  });

  test("fast mode in each agent's words: Codex `fast`, Claude `on`", () => {
    expect(changesFor(codex, { model: "gpt", fast: true })).toEqual([{ configId: "fast-mode", value: "fast" }]);
    expect(changesFor(claude, { model: "opus", fast: true })).toEqual([{ configId: "fast", value: "on" }]);
  });

  test("a level saved before the picker spoke the agent's words still maps", () => {
    expect(changesFor(codex, { model: "gpt", thinking: "minimal" })).toEqual([
      { configId: "reasoning_effort", value: "low" },
    ]);
  });
});

describe("catalogModels", () => {
  test("lists the agent's thinking levels with its names", () => {
    const spec = agentSpec("codex-cli");
    if (!spec) throw new Error("codex-cli is not registered");
    const [model] = catalogModels(spec, codex);
    expect(model?.thinkingLevels?.map((level) => level.id)).toEqual(["low", "medium", "high", "max", "ultra"]);
    expect(model?.currentThinking).toBe("medium");
  });
});
