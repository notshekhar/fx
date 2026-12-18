/**
 * Idle agents are stopped: an adapter nobody has used for `agentIdleMs` is
 * closed, and the next turn starts a fresh one that re-opens the thread's
 * session — while a turn in progress, or a usage read, never wakes or kills
 * one it shouldn't.
 */
import { describe, expect, test } from "bun:test";

import type { PromptResponse } from "@agentclientprotocol/sdk";

import { harness, newThread, replyScript, type FakeAgent, type Script } from "./testing.js";

const IDLE_MS = 40;
const pastIdle = () => new Promise((resolve) => setTimeout(resolve, IDLE_MS * 3));

function closeSpy() {
  const closed: FakeAgent[] = [];
  return { closed, configure: (agent: FakeAgent) => void (agent.close = () => void closed.push(agent)) };
}

describe("idle agents", () => {
  test("an adapter left idle is stopped, and the next turn starts one that re-opens the session", async () => {
    const spy = closeSpy();
    const { core, agents, ended } = harness(replyScript, undefined, { agentIdleMs: IDLE_MS, configure: spy.configure });
    const sessionId = await newThread(core);

    let done = ended(sessionId);
    await core.call("session.send", { sessionId, input: "hi" });
    await done;
    await pastIdle();
    expect(spy.closed).toEqual([agents[0]!]);

    done = ended(sessionId);
    await core.call("session.send", { sessionId, input: "again" });
    await done;
    expect(agents).toHaveLength(2);
    expect(agents[1]!.calls[0]).toBe("reopen acp-1");
  });

  test("an adapter in the middle of a turn is never stopped for being idle", async () => {
    const spy = closeSpy();
    let finish: (response: PromptResponse) => void = () => {};
    const slow: Script = () => new Promise((resolve) => (finish = resolve));
    const { core, ended } = harness(slow, undefined, { agentIdleMs: IDLE_MS, configure: spy.configure });
    const sessionId = await newThread(core);

    const done = ended(sessionId);
    await core.call("session.send", { sessionId, input: "think for a while" });
    await pastIdle();
    expect(spy.closed).toHaveLength(0);

    finish({ stopReason: "end_turn" });
    await done;
    await pastIdle();
    expect(spy.closed).toHaveLength(1);
  });

  test("a usage read asks only the agent named, and a stopped one answers from its last report", async () => {
    const { core, agents } = harness(replyScript, undefined, { agentIdleMs: IDLE_MS });
    const first = (await core.call("quota.status", { agentId: "claude-code" })) as { agentId: string }[];
    expect(first.map((row) => row.agentId)).toEqual(["claude-code"]);
    expect(agents).toHaveLength(1);

    await pastIdle();
    const again = (await core.call("quota.status", { agentId: "claude-code" })) as { checkedAt?: number }[];
    expect(agents).toHaveLength(1);
    expect(again[0]!.checkedAt).toBeNumber();
  });
});
