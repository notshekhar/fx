/**
 * Runs workflows stage by stage, keeping every step in the database so a
 * run picks up where it was after oren restarts (t3code's checkpointed steps).
 *
 * - An **agent** stage runs its prompt as a turn in a thread — a new one, or
 *   an earlier stage's — and its last reply becomes `{{stages.<id>.output}}`.
 * - An **approval** stage waits under "Needs you" until you pick a choice; a
 *   choice outside `continueOn` stops the run.
 * - A failed agent stage pauses the run for you to resume, as in t3code; so
 *   does one that was running when oren closed. Cancelling stops its turn.
 */
import type { StageState, Store, WorkflowRunRow, WorkflowRunStatus } from "../../store/index.js";
import { DEFAULT_AUTOMATION_MODEL, type ThreadRunner, type TurnOutcome } from "../threads.js";
import { fillTemplate, type AgentStage, type Stage, type TemplateScope } from "./definition.js";

export interface EngineDeps {
  readonly store: Store;
  readonly runner: ThreadRunner;
  readonly now: () => number;
  readonly changed: () => void;
  /** Where an agent stage works when neither it nor its workflow names a folder. */
  readonly homeCwd: string;
}

export const INTERRUPTED_STAGE_ERROR = "oren was closed while this stage ran. Resume to run it again.";
const ACTIVE: ReadonlySet<WorkflowRunStatus> = new Set(["running", "waiting", "paused"]);

export class WorkflowEngine {
  readonly #deps: EngineDeps;
  /** Threads an agent stage is running in, this process. */
  readonly #watching = new Set<string>();

  constructor(deps: EngineDeps) {
    this.#deps = deps;
  }

  watches(threadId: string): boolean {
    return this.#watching.has(threadId);
  }

  start(workflowId: string, payload: unknown, trigger: WorkflowRunRow["trigger"]): WorkflowRunRow {
    const workflow = this.#deps.store.workflows.get(workflowId);
    if (!workflow) throw new Error("This workflow no longer exists.");
    const { definition } = workflow;
    const stages = Object.fromEntries(definition.stages.map((stage) => [stage.id, { status: "pending" } satisfies StageState]));
    const title = fillTemplate(definition.title ?? definition.name, { payload, stages: {} }).trim() || definition.name;
    const run = this.#runs.createRun({
      id: crypto.randomUUID(),
      workflowId,
      title,
      definition,
      payload,
      trigger,
      status: "running",
      stageIndex: 0,
      stages,
    });
    this.#advance(run.id);
    return this.#runs.getRun(run.id)!;
  }

  answer(runId: string, choice: string, reason?: string): WorkflowRunRow {
    const run = this.#require(runId);
    const stage = currentStage(run);
    if (run.status !== "waiting" || stage?.type !== "approval") throw new Error("This run isn't waiting for an answer.");
    if (!stage.choices.includes(choice)) throw new Error(`Choose one of: ${stage.choices.join(", ")}.`);
    const answer = { choice, answeredAt: this.#deps.now(), ...(reason?.trim() ? { reason: reason.trim() } : {}) };
    const stages = withStage(run, stage.id, { status: "done", answer, endedAt: this.#deps.now() });
    if (stage.continueOn && !stage.continueOn.includes(choice)) {
      this.#update(runId, { status: "stopped", stages, error: `Stopped at "${stage.id}": ${choice}` });
      return this.#require(runId);
    }
    this.#update(runId, { status: "running", stages, stageIndex: run.stageIndex + 1 });
    this.#advance(runId);
    return this.#require(runId);
  }

  /** Runs a paused run's stage again. */
  resume(runId: string): WorkflowRunRow {
    const run = this.#require(runId);
    if (run.status !== "paused") throw new Error("Only a paused run can be resumed.");
    const stage = currentStage(run);
    const kept = stage ? run.stages[stage.id] : undefined;
    // An agent stage resumes in the thread it already had.
    const stages = stage ? withStage(run, stage.id, { status: "pending", ...(kept?.threadId ? { threadId: kept.threadId } : {}) }) : run.stages;
    this.#update(runId, { status: "running", stages, error: null });
    this.#advance(runId);
    return this.#require(runId);
  }

  cancel(runId: string, reason?: string): WorkflowRunRow {
    const run = this.#require(runId);
    if (!ACTIVE.has(run.status)) throw new Error("This run has already ended.");
    const stage = currentStage(run);
    const state = stage ? run.stages[stage.id] : undefined;
    this.#update(runId, { status: "cancelled", error: reason?.trim() || "Cancelled." });
    if (state?.status === "running" && state.threadId && this.#deps.runner.running(state.threadId)) void this.#deps.runner.stop(state.threadId);
    return this.#require(runId);
  }

  /** A thread's turn ended: the agent stage waiting on it takes the outcome. */
  settled(threadId: string, outcome: TurnOutcome): void {
    this.#watching.delete(threadId);
    for (const run of this.#runs.runsWithStatus("running")) {
      const stage = currentStage(run);
      const state = stage ? run.stages[stage.id] : undefined;
      if (stage?.type !== "agent" || state?.status !== "running" || state.threadId !== threadId) continue;
      const ended = { ...state, endedAt: this.#deps.now() };
      if (outcome.ok) {
        this.#update(run.id, {
          stages: withStage(run, stage.id, { ...ended, status: "done", output: outcome.reply }),
          stageIndex: run.stageIndex + 1,
        });
        this.#advance(run.id);
      } else {
        const error = outcome.error ?? "The stage failed.";
        this.#update(run.id, {
          status: "paused",
          stages: withStage(run, stage.id, { ...ended, status: "failed", error }),
          error: `Stage "${stage.id}" failed: ${error}`,
        });
      }
    }
  }

  /** After a restart: a stage that was running has lost its turn; one not yet started starts. */
  recover(): void {
    for (const run of this.#runs.runsWithStatus("running")) {
      const stage = currentStage(run);
      const state = stage ? run.stages[stage.id] : undefined;
      if (state?.status === "running" && !(state.threadId && this.#deps.runner.running(state.threadId))) {
        this.#update(run.id, {
          status: "paused",
          stages: withStage(run, stage!.id, { ...state, status: "failed", error: INTERRUPTED_STAGE_ERROR }),
          error: INTERRUPTED_STAGE_ERROR,
        });
      } else if (state?.status !== "running") {
        this.#advance(run.id);
      }
    }
  }

  /** Moves a running run on until it waits on a turn or on you, or ends. */
  #advance(runId: string): void {
    const run = this.#require(runId);
    if (run.status !== "running") return;
    const stage = currentStage(run);
    if (!stage) {
      this.#update(runId, { status: "succeeded" });
      return;
    }
    if (stage.type === "approval") {
      this.#update(runId, { status: "waiting", stages: withStage(run, stage.id, { status: "waiting", startedAt: this.#deps.now() }) });
      return;
    }
    this.#startAgentStage(run, stage);
  }

  #startAgentStage(run: WorkflowRunRow, stage: AgentStage): void {
    const { definition } = run;
    const model = stage.model ?? definition.model ?? DEFAULT_AUTOMATION_MODEL;
    try {
      const threadId =
        run.stages[stage.id]?.threadId ??
        (stage.thread ? run.stages[stage.thread]?.threadId : undefined) ??
        this.#deps.runner.create({ cwd: stage.cwd ?? definition.cwd ?? this.#deps.homeCwd, model, title: `${run.title} · ${stage.id}` });
      this.#update(run.id, { stages: withStage(run, stage.id, { status: "running", threadId, startedAt: this.#deps.now() }) });
      this.#watching.add(threadId);
      this.#deps.runner.start({ sessionId: threadId, input: fillTemplate(stage.prompt, scopeOf(run)), model });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const current = this.#require(run.id);
      this.#update(run.id, {
        status: "paused",
        stages: withStage(current, stage.id, { ...current.stages[stage.id], status: "failed", error: message }),
        error: `Stage "${stage.id}" failed: ${message}`,
      });
    }
  }

  get #runs() {
    return this.#deps.store.workflows;
  }

  #require(runId: string): WorkflowRunRow {
    const run = this.#runs.getRun(runId);
    if (!run) throw new Error("This workflow run no longer exists.");
    return run;
  }

  #update(runId: string, change: Parameters<Store["workflows"]["updateRun"]>[1]): void {
    this.#runs.updateRun(runId, change);
    this.#deps.changed();
  }
}

export function currentStage(run: WorkflowRunRow): Stage | undefined {
  return run.definition.stages[run.stageIndex];
}

function withStage(run: WorkflowRunRow, stageId: string, state: StageState): Record<string, StageState> {
  return { ...run.stages, [stageId]: state };
}

function scopeOf(run: WorkflowRunRow): TemplateScope {
  return { payload: run.payload, stages: run.stages };
}
