/**
 * Workflows at oren core's seam: stages run as real thread turns against a
 * fake agent, approvals wait for an answer, and a run survives a restart.
 */
import { describe, expect, test } from "bun:test";
import type { ContentBlock } from "@agentclientprotocol/sdk";

import { harness, replyScript, update, type Script } from "../../core/testing.js";
import type { OrenCore } from "../../core/index.js";
import type { WorkflowRunRow } from "../../store/index.js";
import { FakeClock, settle } from "../testing.js";
import { parseDefinition } from "./definition.js";
import { INTERRUPTED_STAGE_ERROR } from "./engine.js";
import type { WorkflowView } from "./service.js";

const RELEASE = {
  name: "release",
  title: "Release {{payload.name}}",
  cwd: "/tmp/oren-workflow-test",
  stages: [
    { id: "notes", type: "agent", prompt: "Write notes for {{payload.name}}" },
    { id: "ship", type: "approval", title: "Ship {{payload.name}}?", choices: ["Ship", "Hold"], continueOn: ["Ship"] },
    { id: "release", type: "agent", thread: "notes", prompt: "Ship it with these notes: {{stages.notes.output}}" },
  ],
};

const textOf = (blocks: ContentBlock[]) => blocks.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");

async function startRelease(core: OrenCore): Promise<WorkflowRunRow> {
  const workflow = (await core.call("workflows.save", { definition: JSON.stringify(RELEASE) })) as WorkflowView;
  const run = (await core.call("workflows.start", { id: workflow.id, payload: { name: "v2" } })) as WorkflowRunRow;
  await settle();
  return (await core.call("workflows.run", { runId: run.id })) as WorkflowRunRow;
}

const read = async (core: OrenCore, runId: string) => (await core.call("workflows.run", { runId })) as WorkflowRunRow;

describe("workflows", () => {
  test("agent stage → approval → agent stage in the same thread, with outputs carried forward", async () => {
    const { core, agents } = harness(replyScript, undefined, { clock: new FakeClock(Date.now()) });
    const run = await startRelease(core);
    expect(run).toMatchObject({ title: "Release v2", status: "waiting", stageIndex: 1 });
    expect(run.stages["notes"]).toMatchObject({ status: "done", output: "Hi there." });
    expect(textOf(agents[0]!.lastPrompt)).toBe("Write notes for v2");

    await expect(core.call("workflows.answer", { runId: run.id, choice: "Maybe" })).rejects.toThrow("Choose one of: Ship, Hold.");
    await core.call("workflows.answer", { runId: run.id, choice: "Ship" });
    await settle();
    const done = await read(core, run.id);
    expect(done.status).toBe("succeeded");
    expect(done.stages["ship"]?.answer?.choice).toBe("Ship");
    expect(done.stages["release"]?.threadId).toBe(run.stages["notes"]!.threadId!);
    expect(textOf(agents[0]!.lastPrompt)).toBe("Ship it with these notes: Hi there.");
  });

  test("a choice outside continueOn stops the run", async () => {
    const { core } = harness(replyScript, undefined, { clock: new FakeClock(Date.now()) });
    const run = await startRelease(core);
    await core.call("workflows.answer", { runId: run.id, choice: "Hold" });
    expect(await read(core, run.id)).toMatchObject({ status: "stopped", error: 'Stopped at "ship": Hold' });
  });

  test("a failed agent stage pauses the run; Resume runs it again in its thread", async () => {
    let fail = true;
    const flaky: Script = async (events, acp, prompt) => {
      if (fail) {
        fail = false;
        update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "…" } });
        throw new Error("rate limited");
      }
      return replyScript(events, acp, prompt);
    };
    const { core } = harness(flaky, undefined, { clock: new FakeClock(Date.now()) });
    const run = await startRelease(core);
    expect(run.status).toBe("paused");
    expect(run.error).toContain('Stage "notes" failed: rate limited');
    await core.call("workflows.resume", { runId: run.id });
    await settle();
    const resumed = await read(core, run.id);
    expect(resumed.status).toBe("waiting");
    expect(resumed.stages["notes"]?.threadId).toBe(run.stages["notes"]!.threadId!);
  });

  test("survives a restart: a waiting approval still waits, a stage cut off mid-turn pauses for Resume", async () => {
    let hold = true;
    const holding: Script = async (events, acp, prompt) => {
      if (hold) await new Promise(() => {});
      return replyScript(events, acp, prompt);
    };
    const first = harness(holding, undefined, { clock: new FakeClock(Date.now()) });
    const run = await startRelease(first.core);
    expect(run.status).toBe("running");
    await first.core.stop();

    hold = false;
    const second = harness(holding, first.path, { clock: new FakeClock(Date.now()) });
    await second.core.startAutomation();
    expect(await read(second.core, run.id)).toMatchObject({ status: "paused", error: INTERRUPTED_STAGE_ERROR });
    await second.core.call("workflows.resume", { runId: run.id });
    await settle();
    expect((await read(second.core, run.id)).status).toBe("waiting");
    await second.core.stop();

    const third = harness(replyScript, first.path, { clock: new FakeClock(Date.now()) });
    await third.core.startAutomation();
    await third.core.call("workflows.answer", { runId: run.id, choice: "Ship" });
    await settle();
    expect((await read(third.core, run.id)).status).toBe("succeeded");
    await third.core.stop();
  });

  test("cancelling stops the running stage's turn", async () => {
    const holding: Script = () => new Promise(() => {});
    const { core, agents } = harness(holding, undefined, { clock: new FakeClock(Date.now()) });
    const run = await startRelease(core);
    await core.call("workflows.cancel", { runId: run.id });
    expect((await read(core, run.id)).status).toBe("cancelled");
    expect(agents[0]!.calls.some((call) => call.startsWith("cancel "))).toBe(true);
  });
});

describe("definitions", () => {
  test("say plainly what is wrong", () => {
    expect(() => parseDefinition("{")).toThrow("Not valid JSON");
    expect(() => parseDefinition({ name: "x", stages: [] })).toThrow("stages must be a non-empty list.");
    expect(() => parseDefinition({ name: "x", stages: [{ id: "a", type: "approval", title: "t", choices: ["Yes"], continueOn: ["No"] }] })).toThrow(
      "continueOn names a choice that isn't offered.",
    );
    expect(() => parseDefinition({ name: "x", stages: [{ id: "a", type: "agent", prompt: "p", thread: "b" }] })).toThrow(
      "must be an earlier agent stage",
    );
    expect(() => parseDefinition({ name: "bad name", stages: [{ id: "a", type: "agent", prompt: "p" }] })).toThrow("name may use");
  });
});
