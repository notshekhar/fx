/**
 * `/goal` end to end at oren core's seam: the person's `/goal` in, prompts to a
 * fake ACP agent out, until the agent calls oren's `goal_update` tool.
 */
import { describe, expect, test } from "bun:test";

import type { PromptResponse } from "@agentclientprotocol/sdk";

import type { GoalRow } from "../store/index.js";
import { MAX_GOAL_TURNS, parseGoalCommand } from "./goals.js";
import type { OrenCore } from "./index.js";
import { harness, newThread, update, waitFor, type Script } from "./testing.js";

const done = { stopReason: "end_turn" } as PromptResponse;

async function goalOf(core: OrenCore, sessionId: string): Promise<GoalRow | null> {
  return ((await core.call("thread.state", { sessionId })) as { goal: GoalRow | null }).goal;
}

function callGoalUpdate(core: OrenCore, sessionId: string, status: string, note: string) {
  return core.mcpTools.find((tool) => tool.name === "goal_update")!.run({ status, note }, { sessionId });
}

function hookRows(notes: { method: string; params: unknown }[]): string[] {
  return notes
    .filter((note) => note.method === "session.event")
    .map((note) => (note.params as { part: { type: string; data?: unknown } }).part)
    .filter((part) => part.type === "hook-message")
    .map((part) => String(part.data));
}

function turnsEnded(notes: { method: string; params: unknown }[]): number {
  return notes.filter((note) => {
    const params = note.params as { change?: string; running?: boolean };
    return note.method === "session.status" && params.change === "running" && params.running === false;
  }).length;
}

describe("goals", () => {
  test("parses /goal like t3code: show, clear, pause, resume, or a new objective", () => {
    expect(parseGoalCommand("/goal")).toEqual({ type: "show" });
    expect(parseGoalCommand("/goal clear")).toEqual({ type: "clear" });
    expect(parseGoalCommand("/goal Resume")).toEqual({ type: "resume" });
    expect(parseGoalCommand("  /goal all tests pass ")).toEqual({ type: "set", objective: "all tests pass" });
    expect(parseGoalCommand("/goals")).toBeNull();
    expect(parseGoalCommand("/goal x", true)).toBeNull();
  });

  test("the agent is continued after every turn until it calls goal_update", async () => {
    const prompts: string[] = [];
    let id = "";
    const script: Script = async (events, acp, prompt) => {
      prompts.push(prompt);
      update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: `step ${prompts.length}` } });
      if (prompts.length === 3) callGoalUpdate(core, id, "complete", "12 tests pass");
      return done;
    };
    const test = harness(script);
    const core = test.core;
    id = await newThread(core);
    await core.call("session.send", { sessionId: id, input: "/goal all tests pass" });
    await waitFor(() => turnsEnded(test.notes) === 3);
    await Bun.sleep(20);

    expect(prompts).toHaveLength(3);
    expect(prompts[0]).toContain("The person set a goal for this thread: all tests pass");
    expect(prompts[1]).toContain("Continue working toward the goal: all tests pass");
    expect(prompts[2]).toContain(`turn 3 of at most ${MAX_GOAL_TURNS}`);
    expect(await goalOf(core, id)).toMatchObject({ status: "complete", turns: 2, note: "12 tests pass" });
    expect(hookRows(test.notes)).toEqual([
      "Goal not met yet; continuing (turn 2 of 30)",
      "Goal not met yet; continuing (turn 3 of 30)",
      "Goal met: 12 tests pass",
    ]);
    // The person's `/goal` is what the thread shows; the agent got the kickoff.
    const users = test.notes
      .map((note) => (note.params as { part?: { type: string; data?: { text?: string } } }).part)
      .filter((part) => part?.type === "user-message");
    expect(users.map((part) => part!.data!.text)).toEqual(["/goal all tests pass"]);
    await core.stop();
  });

  test("stopping a goal's turn pauses it, and resume goes on", async () => {
    let finish: () => void = () => {};
    let prompts = 0;
    let id = "";
    const test = harness(async () => {
      prompts += 1;
      if (prompts > 1) {
        callGoalUpdate(core, id, "complete", "shipped");
        return done;
      }
      await new Promise<void>((resolve) => (finish = resolve));
      return { stopReason: "cancelled" };
    });
    const { core, ended } = test;
    id = await newThread(core);
    const stopped = ended(id);
    await core.call("session.send", { sessionId: id, input: "/goal ship it" });
    await waitFor(() => prompts === 1);
    await core.call("session.cancel", { sessionId: id });
    finish();
    await stopped;
    await Bun.sleep(10);
    expect(prompts).toBe(1);
    expect(await goalOf(core, id)).toMatchObject({ status: "paused" });

    await core.call("goal.control", { sessionId: id, action: "resume" });
    await waitFor(() => turnsEnded(test.notes) === 2);
    expect(prompts).toBe(2);
    expect((await goalOf(core, id))?.status).toBe("complete");
    await core.call("goal.control", { sessionId: id, action: "clear" });
    expect(await goalOf(core, id)).toBeNull();
    await core.stop();
  });

  test("a goal the agent never meets stops after the turn cap", async () => {
    let prompts = 0;
    const { core } = harness(async () => {
      prompts += 1;
      return done;
    });
    const id = await newThread(core);
    await core.call("session.send", { sessionId: id, input: "/goal impossible" });
    await waitFor(() => prompts >= MAX_GOAL_TURNS, 5_000);
    await Bun.sleep(30);
    expect(prompts).toBe(MAX_GOAL_TURNS);
    expect(await goalOf(core, id)).toMatchObject({ status: "limited", turns: MAX_GOAL_TURNS });
    await core.stop();
  });

  test("a goal survives a restart, and goal_update without one is refused", async () => {
    let finish: () => void = () => {};
    const first = harness(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return { stopReason: "cancelled" };
    });
    const id = await newThread(first.core);
    expect(() => callGoalUpdate(first.core, id, "complete", "x")).toThrow("no active goal");
    const stopped = first.ended(id);
    await first.core.call("session.send", { sessionId: id, input: "/goal keep going" });
    await Bun.sleep(5);
    await first.core.call("goal.control", { sessionId: id, action: "pause" });
    finish();
    await stopped;
    await first.core.stop();

    const second = harness(async () => done, first.path);
    expect(await goalOf(second.core, id)).toMatchObject({ objective: "keep going", status: "paused" });
    await second.core.stop();
  });
});
