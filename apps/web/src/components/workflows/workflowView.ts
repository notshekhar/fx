/** What the Workflows page shows of runs: which need you, and how a run and its stages read. */
import type {
  StageState,
  WorkflowRun,
  WorkflowRunStatus,
  WorkflowStage,
} from "../../loop/automation";

export const RUN_STATUS_LABELS: Record<WorkflowRunStatus, string> = {
  running: "Running",
  waiting: "Needs you",
  paused: "Paused",
  succeeded: "Succeeded",
  failed: "Failed",
  stopped: "Stopped",
  cancelled: "Cancelled",
};

export function runStatusVariant(
  status: WorkflowRunStatus,
): "success" | "error" | "info" | "warning" | "outline" {
  switch (status) {
    case "succeeded":
      return "success";
    case "failed":
      return "error";
    case "running":
      return "info";
    case "waiting":
    case "paused":
      return "warning";
    default:
      return "outline";
  }
}

/** Runs waiting on an answer, oldest first: the order t3code's "Needs you" works through them. */
export function needsYou(runs: readonly WorkflowRun[]): WorkflowRun[] {
  return runs.filter((run) => run.status === "waiting").sort((a, b) => a.updatedAt - b.updatedAt);
}

export interface StageRow {
  readonly stage: WorkflowStage;
  readonly state: StageState;
  readonly current: boolean;
}

export function stageRows(run: WorkflowRun): StageRow[] {
  const active = run.status === "running" || run.status === "waiting" || run.status === "paused";
  return run.definition.stages.map((stage, index) => ({
    stage,
    state: run.stages[stage.id] ?? { status: "pending" },
    current: active && index === run.stageIndex,
  }));
}

/** The approval a waiting run asks, with its question filled in from the run. */
export function openQuestion(
  run: WorkflowRun,
): { title: string; choices: readonly string[] } | null {
  const stage = run.definition.stages[run.stageIndex];
  if (run.status !== "waiting" || stage?.type !== "approval") return null;
  return { title: fillTitle(stage.title, run), choices: stage.choices };
}

/** `{{payload.x}}` / `{{stages.id.output}}` in an approval's title, as core fills prompts. */
export function fillTitle(template: string, run: WorkflowRun): string {
  const scope: Record<string, unknown> = { payload: run.payload, stages: run.stages };
  return template.replace(/\{\{([^{}]*)\}\}/g, (_match, raw: string) => {
    let current: unknown = scope;
    for (const segment of raw.trim().split(".")) {
      if (typeof current !== "object" || current === null || !Object.hasOwn(current, segment))
        return "";
      current = (current as Record<string, unknown>)[segment];
    }
    if (current === undefined || current === null) return "";
    return typeof current === "string" ? current : JSON.stringify(current);
  });
}

/** What a new workflow opens with: one of each stage, showing how outputs carry forward. */
export const EXAMPLE_DEFINITION = `${JSON.stringify(
  {
    name: "release",
    title: "Release {{payload.name}}",
    description: "Write notes, ask before shipping, then ship.",
    stages: [
      {
        id: "notes",
        type: "agent",
        prompt: "Write release notes for {{payload.name}} from the commits since the last tag.",
      },
      {
        id: "ship",
        type: "approval",
        title: "Ship {{payload.name}}?",
        choices: ["Ship", "Hold"],
        continueOn: ["Ship"],
      },
      {
        id: "release",
        type: "agent",
        thread: "notes",
        prompt: "Ship it. Use these notes:\n\n{{stages.notes.output}}",
      },
    ],
  },
  null,
  2,
)}\n`;
