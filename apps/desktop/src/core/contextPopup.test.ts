/** The numbers behind the context ring's popup, over real cores and databases. */
import { describe, expect, test } from "bun:test";
import type { PromptResponse } from "@agentclientprotocol/sdk";
import type { TranscriptContext } from "@oren/transcript";

import type { OrenCore } from "./index";
import { harness, newThread, update, type Script } from "./testing";

interface ThreadUsage {
  readonly turns: number;
  readonly pricedTurns: number;
  readonly costUsd: number | null;
  readonly limits: readonly { id: string; utilization: number; resetsAt?: number }[];
  readonly compactsAutomatically: boolean;
}

const usageOf = (core: OrenCore, sessionId: string) => core.call("usage.session", { sessionId }) as Promise<ThreadUsage>;

const contextOf = async (core: OrenCore, sessionId: string) =>
  ((await core.call("session.messages", { sessionId })) as { context?: TranscriptContext }).context;

async function send(run: ReturnType<typeof harness>, sessionId: string, model = "claude-code/default"): Promise<void> {
  const done = run.ended(sessionId);
  await run.core.call("session.send", { sessionId, input: "hi", model });
  await done;
}

/** Ends each turn with the session's running cost, as Claude and opencode report it. */
const costing =
  (...totals: number[]): Script =>
  async (events, acp) => {
    update(acp, events, { sessionUpdate: "usage_update", used: 10, size: 100, cost: { amount: totals.shift()!, currency: "USD" } });
    return { stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } } as PromptResponse;
  };

describe("the context popup", () => {
  test("a thread resumed after a restart is charged for its new turn only", async () => {
    const first = harness(costing(1, 3));
    const id = await newThread(first.core);
    await send(first, id);
    await send(first, id);
    await first.core.stop();

    // The agent carries on from the total its session had: 3, then 3.5.
    const second = harness(costing(3.5), first.path);
    await send(second, id);
    expect(second.agents[0]?.calls).toContain("reopen acp-1");
    expect((await usageOf(second.core, id)).costUsd).toBeCloseTo(3.5, 6);
    await second.core.stop();
  });

  test("after a switch of agents, nothing of the last agent's reading is left", async () => {
    const run = harness(async (events, acp, prompt) => {
      const claude = prompt.includes("hi") && run.agents.length === 1;
      update(acp, events, { sessionUpdate: "usage_update", used: claude ? 900 : 20, size: 1000, ...(claude ? { _meta: { "_claude/model": "claude-opus-5-6" } } : {}) });
      return { stopReason: "end_turn", ...(claude ? { usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 } } : {}) } as PromptResponse;
    });
    const id = await newThread(run.core);
    await send(run, id);
    expect(await contextOf(run.core, id)).toMatchObject({ used: 900, agent: "claude-code", model: "claude-opus-5-6", lastTurn: { input: 5 } });
    await send(run, id, "codex-cli/default");
    expect(await contextOf(run.core, id)).toEqual({ used: 20, size: 1000, agent: "codex-cli" });
    await run.core.stop();
  });

  test("a turn that gives no tokens clears the last turn's", async () => {
    let turns = 0;
    const run = harness(async (events, acp) => {
      update(acp, events, { sessionUpdate: "usage_update", used: 10, size: 100 });
      return { stopReason: "end_turn", ...(turns++ === 0 ? { usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 } } : {}) } as PromptResponse;
    });
    const id = await newThread(run.core);
    await send(run, id);
    expect((await contextOf(run.core, id))?.lastTurn).toBeDefined();
    await send(run, id);
    expect((await contextOf(run.core, id))?.lastTurn).toBeUndefined();
    await run.core.stop();
  });

  test("Grok, which reports only at the turn's end, gets a ring and a price", async () => {
    const run = harness(async () =>
      ({
        stopReason: "end_turn",
        _meta: { totalTokens: 27237, modelId: "grok-4.7", usage: { inputTokens: 80647, outputTokens: 157, cachedReadTokens: 55424, costUsdTicks: 268940000 } },
      }) as unknown as PromptResponse,
    );
    const id = await newThread(run.core);
    await send(run, id);
    expect(await contextOf(run.core, id)).toMatchObject({ used: 27237, model: "grok-4.7", lastTurn: { cacheRead: 55424 } });
    expect((await usageOf(run.core, id)).costUsd).toBeCloseTo(0.026894, 6);
    await run.core.stop();
  });

  test("plan limits are the account's newest, without windows that have reset", async () => {
    const soon = Math.floor(Date.now() / 1000) + 3600;
    const readings = [
      { five_hour: { utilization: 0.9, resetsAt: soon - 7200 }, seven_day: { utilization: 0.2, resetsAt: soon } },
      { seven_day: { utilization: 0.6, resetsAt: soon } },
    ];
    const run = harness(async (events, acp) => {
      update(acp, events, { sessionUpdate: "usage_update", used: 1, size: 2, _meta: { "_claude/rateLimit": { unifiedWindows: readings.shift() } } });
      return { stopReason: "end_turn" };
    });
    const older = await newThread(run.core);
    const newer = await newThread(run.core);
    await send(run, older);
    await send(run, newer);
    expect((await usageOf(run.core, older)).limits).toEqual([{ id: "seven_day", utilization: 0.6, resetsAt: soon }]);
    await run.core.stop();
  });

  test("it says the agent compacts on its own only while that is on", async () => {
    const run = harness(async () => ({ stopReason: "end_turn" }));
    const id = await newThread(run.core);
    await send(run, id);
    expect((await usageOf(run.core, id)).compactsAutomatically).toBe(true);
    await run.core.call("settings.set", { key: "claude.autoCompact", value: false });
    expect((await usageOf(run.core, id)).compactsAutomatically).toBe(false);
    await run.core.stop();
  });

  test("turns without a price are counted apart", async () => {
    let turns = 0;
    const run = harness(async (events, acp) => {
      if (turns++ === 0) update(acp, events, { sessionUpdate: "usage_update", used: 1, size: 2, cost: { amount: 1, currency: "USD" } });
      return { stopReason: "end_turn", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 } } as PromptResponse;
    });
    const id = await newThread(run.core);
    await send(run, id);
    await send(run, id);
    expect(await usageOf(run.core, id)).toMatchObject({ turns: 2, pricedTurns: 1, costUsd: 1 });
    await run.core.stop();
  });
});
