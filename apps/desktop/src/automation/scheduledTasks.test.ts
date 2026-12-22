/**
 * Scheduled tasks at oren core's seam: a real database, a fake ACP agent, and
 * a clock the test moves. Runs are ordinary thread turns.
 */
import { describe, expect, test } from "bun:test";
import type { ContentBlock } from "@agentclientprotocol/sdk";

import { harness, replyScript, type Script } from "../core/testing.js";
import type { OrenCore } from "../core/index.js";
import type { TaskRunRow } from "../store/index.js";
import type { TaskView } from "./scheduledTasks.js";
import { MISSED_RUN_ERROR } from "./scheduler.js";
import { INTERRUPTED_RUN_ERROR } from "./taskDispatch.js";
import { FakeClock, settle } from "./testing.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const CWD = "/tmp/oren-automation-test-project";
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();

const textOf = (blocks: ContentBlock[]) => blocks.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");

function save(core: OrenCore, input: Record<string, unknown>): Promise<TaskView> {
  return core.call("scheduledTasks.upsert", {
    title: "Nightly check",
    prompt: "check deps",
    cwd: CWD,
    model: "claude-code/default",
    threadMode: "new_thread",
    ...input,
  }) as Promise<TaskView>;
}

async function task(core: OrenCore, id: string): Promise<TaskView> {
  const { tasks } = (await core.call("scheduledTasks.list", {})) as { tasks: TaskView[] };
  return tasks.find((candidate) => candidate.id === id)!;
}

const runs = (core: OrenCore, id: string) => core.call("scheduledTasks.runs", { id }) as Promise<TaskRunRow[]>;
const threads = async (core: OrenCore) => (await core.call("session.list", {})) as { id: string; name?: string; firstUserMessage?: string }[];

/** A script that holds any prompt containing "hold" until `release` is called. */
function holdingScript(): { script: Script; release: () => void } {
  let release = () => {};
  const script: Script = async (events, acp, prompt) => {
    if (prompt.includes("hold")) await new Promise<void>((resolve) => (release = resolve));
    return replyScript(events, acp, prompt);
  };
  return { script, release: () => release() };
}

describe("scheduled tasks", () => {
  test("an interval task runs on time, in a new thread each run, and its runs succeed", async () => {
    const clock = new FakeClock(at(2026, 12, 21, 10));
    const { core } = harness(replyScript, undefined, { clock });
    const saved = await save(core, { schedule: { type: "interval", everyMs: HOUR } });
    expect(saved.nextRunAt).toBe(clock.time + HOUR);
    await core.startAutomation();

    clock.advance(HOUR);
    await settle();
    let now = await task(core, saved.id);
    expect(now.runCount).toBe(1);
    expect(now.lastRunStatus).toBe("succeeded");
    expect(now.nextRunAt).toBe(clock.time + HOUR);
    const [first] = await threads(core);
    expect(first).toMatchObject({ name: "Nightly check", firstUserMessage: "check deps" });

    clock.advance(HOUR);
    await settle();
    now = await task(core, saved.id);
    expect(now.runCount).toBe(2);
    expect(await threads(core)).toHaveLength(2);
    expect((await runs(core, saved.id)).map((run) => [run.trigger, run.status])).toEqual([
      ["scheduled", "succeeded"],
      ["scheduled", "succeeded"],
    ]);
    await core.stop();
  });

  test("one thread keeps the conversation; a fresh session each run hears nothing of the last run", async () => {
    const { core, agents } = harness(replyScript, undefined, { clock: new FakeClock(at(2026, 12, 21, 10)) });
    const continuing = await save(core, { title: "Continue", schedule: { type: "interval", everyMs: HOUR }, threadMode: "continue" });
    await core.call("scheduledTasks.runNow", { id: continuing.id });
    await settle();
    await core.call("scheduledTasks.runNow", { id: continuing.id });
    await settle();
    const bound = (await task(core, continuing.id)).threadId;
    expect(bound).not.toBeNull();
    expect((await runs(core, continuing.id)).every((run) => run.threadId === bound)).toBe(true);
    expect(agents[0]!.calls.filter((call) => call === "newSession")).toHaveLength(1);

    const fresh = await save(core, {
      title: "Fresh",
      schedule: { type: "interval", everyMs: HOUR },
      threadMode: "fresh_session",
      prompt: "fresh run",
    });
    await core.call("scheduledTasks.runNow", { id: fresh.id });
    await settle();
    await core.call("scheduledTasks.runNow", { id: fresh.id });
    await settle();
    expect(agents[0]!.calls.filter((call) => call === "newSession")).toHaveLength(3);
    expect(textOf(agents[0]!.lastPrompt)).toBe("fresh run");
    expect((await task(core, fresh.id)).lastRunStatus).toBe("succeeded");
    await core.stop();
  });

  test("Run now runs at once without using up the scheduled time; a webhook task can't be run by hand", async () => {
    const clock = new FakeClock(at(2026, 12, 21, 10));
    const { core } = harness(replyScript, undefined, { clock });
    const saved = await save(core, { schedule: { type: "fixed_time", timeOfDay: "23:00" } });
    await core.call("scheduledTasks.runNow", { id: saved.id });
    await settle();
    const now = await task(core, saved.id);
    expect(now.nextRunAt).toBe(at(2026, 12, 21, 23));
    expect((await runs(core, saved.id))[0]).toMatchObject({ trigger: "manual", status: "succeeded" });

    const hook = await save(core, { schedule: { type: "webhook", signature: null } });
    expect(hook.webhook?.path).toStartWith(`/hooks/tasks/${hook.id}/`);
    expect(hook.webhook?.url).toBeNull();
    await expect(core.call("scheduledTasks.runNow", { id: hook.id })).rejects.toThrow("A webhook task runs when its URL is called.");
    await core.stop();
  });

  test("Queue waits for the thread's running turn to end before the run goes", async () => {
    const { script, release } = holdingScript();
    const { core, ended } = harness(script, undefined, { clock: new FakeClock(at(2026, 12, 21, 10)) });
    const saved = await save(core, {
      title: "Queued",
      prompt: "hold then report",
      schedule: { type: "interval", everyMs: HOUR },
      threadMode: "continue",
    });
    await core.call("scheduledTasks.runNow", { id: saved.id });
    await settle();
    const threadId = (await task(core, saved.id)).threadId!;
    await core.call("scheduledTasks.upsert", { ...saved, prompt: "second run", schedule: saved.schedule });
    await core.call("scheduledTasks.runNow", { id: saved.id });
    expect((await task(core, saved.id)).lastRunStatus).toBe("queued");

    const firstEnded = ended(threadId);
    release();
    await firstEnded;
    await settle(10);
    expect((await runs(core, saved.id)).map((run) => run.status)).toEqual(["succeeded", "succeeded"]);
    await core.stop();
  });

  test("after a restart: a fixed time missed by more than 10 minutes is skipped and says so, a one-off time runs, a cut-off run fails", async () => {
    const { script } = holdingScript();
    const first = harness(script, undefined, { clock: new FakeClock(at(2026, 12, 21, 8)) });
    const nightly = await save(first.core, { title: "Morning", schedule: { type: "fixed_time", timeOfDay: "09:00" } });
    const once = await save(first.core, { title: "Once", schedule: { type: "once", runAt: at(2026, 12, 21, 9, 30) } });
    const held = await save(first.core, { title: "Held", prompt: "hold", schedule: { type: "interval", everyMs: HOUR } });
    await first.core.call("scheduledTasks.runNow", { id: held.id });
    await settle();
    expect((await task(first.core, held.id)).lastRunStatus).toBe("running");
    await first.core.stop();

    const clock = new FakeClock(at(2026, 12, 21, 11));
    const second = harness(replyScript, first.path, { clock });
    await second.core.startAutomation();
    await settle();
    expect(await task(second.core, nightly.id)).toMatchObject({
      lastRunStatus: "failed",
      lastRunError: MISSED_RUN_ERROR,
      runCount: 0,
      nextRunAt: at(2026, 12, 22, 9),
    });
    expect(await task(second.core, once.id)).toMatchObject({ lastRunStatus: "succeeded", runCount: 1, nextRunAt: null });
    // Its interval was due as well, so it ran again once the cut-off run was closed.
    expect((await runs(second.core, held.id)).map((run) => [run.trigger, run.status, run.error])).toEqual([
      ["scheduled", "succeeded", null],
      ["manual", "failed", INTERRUPTED_RUN_ERROR],
    ]);
    await second.core.stop();
  });

  test("saving checks the schedule, and deleting a task's thread deletes the task", async () => {
    const { core } = harness(replyScript, undefined, { clock: new FakeClock(at(2026, 12, 21, 10)) });
    await expect(save(core, { schedule: { type: "once", runAt: at(2026, 12, 21, 9) } })).rejects.toThrow("The run time has passed.");
    await expect(save(core, { schedule: { type: "interval", everyMs: 1_000 } })).rejects.toThrow("at least 1 minute");
    await expect(save(core, { schedule: { type: "webhook", signature: { header: "x-sig", encoding: "hex", prefix: "" } } })).rejects.toThrow(
      "secret",
    );

    const bound = await save(core, { schedule: { type: "interval", everyMs: HOUR }, threadMode: "continue" });
    await core.call("scheduledTasks.runNow", { id: bound.id });
    await settle();
    await core.call("session.delete", { sessionId: (await task(core, bound.id)).threadId });
    expect(await task(core, bound.id)).toBeUndefined();
    await core.stop();
  });
});
