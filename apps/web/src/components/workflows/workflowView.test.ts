import { describe, expect, test } from "bun:test";

import type { WorkflowRun } from "../../loop/automation";
import { needsYou, openQuestion, stageRows } from "./workflowView";

const run = (patch: Partial<WorkflowRun>): WorkflowRun => ({
  id: "r1",
  workflowId: "w1",
  title: "Release v2",
  definition: {
    name: "release",
    stages: [
      { id: "notes", type: "agent", prompt: "notes" },
      {
        id: "ship",
        type: "approval",
        title: "Ship {{payload.name}}? {{stages.notes.output}}",
        choices: ["Ship", "Hold"],
      },
    ],
  },
  payload: { name: "v2" },
  trigger: "manual",
  status: "waiting",
  stageIndex: 1,
  stages: { notes: { status: "done", output: "3 fixes" }, ship: { status: "waiting" } },
  error: null,
  createdAt: 1,
  updatedAt: 1,
  ...patch,
});

describe("the Workflows page", () => {
  test("Needs you lists waiting runs, oldest first", () => {
    const runs = [
      run({ id: "new", updatedAt: 5 }),
      run({ id: "done", status: "succeeded" }),
      run({ id: "old", updatedAt: 2 }),
    ];
    expect(needsYou(runs).map((r) => r.id)).toEqual(["old", "new"]);
  });

  test("a waiting run's question is filled from its payload and earlier outputs", () => {
    expect(openQuestion(run({}))).toEqual({ title: "Ship v2? 3 fixes", choices: ["Ship", "Hold"] });
    expect(openQuestion(run({ status: "running" }))).toBeNull();
  });

  test("stages read in order, the current one marked only while the run is going", () => {
    expect(stageRows(run({})).map((row) => [row.stage.id, row.state.status, row.current])).toEqual([
      ["notes", "done", false],
      ["ship", "waiting", true],
    ]);
    expect(stageRows(run({ status: "succeeded", stageIndex: 2 })).some((row) => row.current)).toBe(
      false,
    );
  });
});
