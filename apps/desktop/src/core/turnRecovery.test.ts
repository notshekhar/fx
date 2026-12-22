/**
 * Turns that stop before they are done, at oren core's seam: a fake ACP agent
 * that hits a usage limit or is cut off by a restart, and a real database
 * reopened by a second core the way a relaunch does.
 */
import { describe, expect, test } from "bun:test";

import type { PromptResponse } from "@agentclientprotocol/sdk";

import { openStore } from "../store/index.js";
import type { OrenCore } from "./index.js";
import { harness, newThread, waitFor, type Script } from "./testing.js";
import { LIMIT_PROMPT, MAX_RECOVERIES, RESTART_PROMPT, type UsageLimitState } from "./turnRecovery.js";
import { usageLimitOf } from "./usageLimit.js";

const done = { stopReason: "end_turn" } as PromptResponse;

/** Claude's adapter at a usage limit: ACP's -32003 with the reset time. */
function quotaExceeded(resetsAt: number): Error {
  return Object.assign(new Error("Quota exceeded"), { code: -32003, data: { resetsAt: new Date(resetsAt).toISOString(), errorKind: "rate_limit" } });
}

async function limitOf(core: OrenCore, sessionId: string): Promise<UsageLimitState | null> {
  return ((await core.call("thread.state", { sessionId })) as { limit: UsageLimitState | null }).limit;
}

function hookRows(notes: { method: string; params: unknown }[]): string[] {
  return notes
    .map((note) => (note.params as { part?: { type: string; data?: unknown } }).part)
    .filter((part) => part?.type === "hook-message")
    .map((part) => String(part!.data));
}

function userMessages(notes: { method: string; params: unknown }[]): string[] {
  return notes
    .map((note) => (note.params as { part?: { type: string; data?: { text?: string } } }).part)
    .filter((part) => part?.type === "user-message")
    .map((part) => part!.data!.text ?? "");
}

/** An agent that hangs on its first prompt (a turn oren is cut off in) and answers the rest. */
function hangsFirst(prompts: string[]): Script {
  return async (_events, _acp, prompt) => {
    prompts.push(prompt);
    if (prompts.length === 1) await new Promise(() => {});
    return done;
  };
}

describe("usage limits", () => {
  test("reads the limit and its reset from each agent's wording", () => {
    const now = Date.parse("2026-12-20T10:00:00Z");
    expect(usageLimitOf(quotaExceeded(now + 60_000), [], now)).toEqual({ resetAt: now + 60_000, message: "Quota exceeded" });
    expect(usageLimitOf(new Error("You've hit your usage limit. Try again in 2 hours."), [], now)?.resetAt).toBe(now + 7_200_000);
    expect(usageLimitOf(new Error("Claude AI usage limit reached|1766228400"), [], now)?.resetAt).toBe(1766228400_000);
    const quota = [{ poolId: "plan", meters: [{ meterId: "5h", status: "exceeded", resetsAt: "2026-12-20T13:00:00Z" }] }];
    expect(usageLimitOf(new Error("You've hit your usage limit."), quota, now)?.resetAt).toBe(Date.parse("2026-12-20T13:00:00Z"));
    expect(usageLimitOf(new Error("not signed in"), quota, now)).toBeNull();
  });

  test("a turn stopped by a usage limit offers resume, which continues it", async () => {
    const prompts: string[] = [];
    const resetAt = Date.now() + 3_600_000;
    const { core, ended, notes } = harness(async (_events, _acp, prompt) => {
      prompts.push(prompt);
      if (prompts.length === 1) throw quotaExceeded(resetAt);
      return done;
    });
    const id = await newThread(core);
    const failed = ended(id);
    await core.call("session.send", { sessionId: id, input: "build it" });
    await failed;
    expect(await limitOf(core, id)).toMatchObject({ resetAt, autoResume: false, message: "Quota exceeded" });

    await core.call("limit.resume", { sessionId: id });
    await waitFor(() => prompts.length === 2);
    await Bun.sleep(10);
    // The person's message isn't sent again: the agent is told to continue.
    expect(prompts[1]?.endsWith(LIMIT_PROMPT)).toBe(true);
    expect(userMessages(notes)).toEqual(["build it"]);
    expect(await limitOf(core, id)).toBeNull();
    await core.stop();
  });

  test("resume at reset is kept across a restart and fires once the limit resets", async () => {
    const resetAt = Date.now() + 150;
    const first = harness(async () => {
      throw quotaExceeded(resetAt);
    });
    const id = await newThread(first.core);
    const failed = first.ended(id);
    await first.core.call("session.send", { sessionId: id, input: "build it" });
    await failed;
    await first.core.call("limit.autoResume", { sessionId: id, autoResume: true });
    await first.core.call("limit.snooze", { sessionId: id, snooze: true });
    const rows = (await first.core.call("session.list", {})) as { id: string; snoozedUntil?: number }[];
    expect(rows.find((row) => row.id === id)?.snoozedUntil).toBe(resetAt);
    await first.core.stop();

    const prompts: string[] = [];
    const second = harness(async (_events, _acp, prompt) => {
      prompts.push(prompt);
      return done;
    }, first.path);
    second.core.resumeInterruptedTurns();
    expect(await limitOf(second.core, id)).toMatchObject({ autoResume: true, snoozedUntil: resetAt });
    await waitFor(() => prompts.length === 1);
    expect(prompts[0]).toContain(LIMIT_PROMPT);
    expect(hookRows(second.notes)).toEqual(["The usage limit reset; resumed"]);
    await second.core.stop();
  });
});

describe("turns cut off by a restart", () => {
  test("an update's restart re-opens the agent's session and continues the turn, once", async () => {
    const first = harness(hangsFirst([]));
    const id = await newThread(first.core);
    await first.core.call("session.send", { sessionId: id, input: "hello" });
    await Bun.sleep(10);
    first.core.markTurnsForResume();
    await first.core.stop();

    const prompts: string[] = [];
    const second = harness(async (_events, _acp, prompt) => {
      prompts.push(prompt);
      return done;
    }, first.path);
    const resumed = second.ended(id);
    second.core.resumeInterruptedTurns();
    await resumed;
    expect(second.agents[0]?.calls).toContain("reopen acp-1");
    expect(prompts).toHaveLength(1);
    expect(prompts[0]?.endsWith(RESTART_PROMPT)).toBe(true);
    expect(userMessages(second.notes)).toEqual([]);
    expect(hookRows(second.notes)).toEqual(["oren restarted and resumed this turn"]);
    await second.core.stop();

    // It finished: a later launch has nothing to continue.
    const third = harness(async () => done, first.path);
    third.core.resumeInterruptedTurns();
    await Bun.sleep(20);
    expect(third.agents).toHaveLength(0);
    await third.core.stop();
  });

  test("a plain quit is the person's choice: nothing is continued", async () => {
    const first = harness(hangsFirst([]));
    const id = await newThread(first.core);
    await first.core.call("session.send", { sessionId: id, input: "hello" });
    await Bun.sleep(10);
    await first.core.stop();

    const second = harness(async () => done, first.path);
    second.core.resumeInterruptedTurns();
    await Bun.sleep(20);
    expect(second.agents).toHaveLength(0);
    await second.core.stop();
  });

  test("a turn that keeps dying with oren, or whose thread is snoozed, waits for the person", async () => {
    const first = harness(async () => done);
    const dying = await newThread(first.core);
    const snoozed = await newThread(first.core);
    await first.core.call("session.snooze", { sessionId: snoozed, until: Date.now() + 60_000 });
    await first.core.stop();
    const store = openStore(first.path);
    store.interruptedTurns.started(dying, "claude-code/default", MAX_RECOVERIES);
    store.interruptedTurns.started(snoozed, "claude-code/default", 0);
    store.db.close();

    const second = harness(async () => done, first.path);
    second.core.resumeInterruptedTurns();
    await Bun.sleep(20);
    expect(second.agents).toHaveLength(0);
    await second.core.stop();
    const after = openStore(first.path);
    expect(after.interruptedTurns.all()).toEqual([]);
    after.db.close();
  });
});

describe("snooze", () => {
  test("a snoozed thread is listed with its wake time, and a new message wakes it", async () => {
    const { core, ended } = harness(async () => done);
    const id = await newThread(core);
    const until = Date.now() + 60_000;
    await core.call("session.snooze", { sessionId: id, until });
    const listed = async () => ((await core.call("session.list", {})) as { id: string; snoozedUntil?: number }[]).find((row) => row.id === id);
    expect((await listed())?.snoozedUntil).toBe(until);
    const finished = ended(id);
    await core.call("session.send", { sessionId: id, input: "hi" });
    await finished;
    expect((await listed())?.snoozedUntil).toBeUndefined();
    await core.stop();
  });
});
