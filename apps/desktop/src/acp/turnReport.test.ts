/** Real prompt responses, as each agent sent them (2026-12-22, and oren.db's kept turns). */
import { describe, expect, test } from "bun:test";
import type { PromptResponse } from "@agentclientprotocol/sdk";

import { contextSizes, turnReport } from "./turnReport";

const response = (fields: object) => ({ stopReason: "end_turn", ...fields }) as PromptResponse;

const GROK = response({
  _meta: {
    totalTokens: 27237,
    modelId: "grok-4.7",
    inputTokens: 27203,
    usage: { inputTokens: 80647, outputTokens: 157, totalTokens: 80804, cachedReadTokens: 55424, cacheCreationTokens: 0, reasoningTokens: 81, costUsdTicks: 268940000 },
  },
});

describe("what a turn's response says it used", () => {
  test("opencode counts reasoning beside the output, so it is added in", () => {
    const usage = { inputTokens: 851, outputTokens: 143, cachedReadTokens: 13312, thoughtTokens: 179, totalTokens: 14485 };
    expect(turnReport(response({ usage })).tokens).toEqual({ input: 851, output: 322, cacheRead: 13312, cacheWrite: 0, reasoning: 179 });
  });

  test("Antigravity counts it in the output, so it stays as it is", () => {
    const usage = { inputTokens: 12335, outputTokens: 746, thoughtTokens: 417, totalTokens: 13081 };
    expect(turnReport(response({ usage })).tokens).toEqual({ input: 12335, output: 746, cacheRead: 0, cacheWrite: 0, reasoning: 417 });
  });

  test("Grok's context is the last call's, its tokens the turn's, its cost in ticks", () => {
    const report = turnReport(GROK);
    expect(report.context).toEqual({ used: 27237, model: "grok-4.7" });
    expect(report.tokens).toEqual({ input: 25223, output: 157, cacheRead: 55424, cacheWrite: 0, reasoning: 81 });
    expect(report.costUsd).toBeCloseTo(0.026894, 6);
  });

  test("a response with no usage, or none at all, reports nothing", () => {
    expect(turnReport(response({}))).toEqual({});
    expect(turnReport(undefined)).toEqual({});
  });

  test("window sizes come from the model list of an opened session", () => {
    const opened = { models: { availableModels: [{ modelId: "grok-4.7", _meta: { totalContextTokens: 256000 } }, { modelId: "x" }] } };
    expect([...contextSizes(opened)]).toEqual([["grok-4.7", 256000]]);
    expect(contextSizes(undefined).size).toBe(0);
  });
});
