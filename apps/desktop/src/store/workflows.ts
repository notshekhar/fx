/** Workflow definitions and their runs (automation/workflows/). Only the rows. */
import type { DatabaseSync } from "node:sqlite";

import type { WorkflowDefinition } from "../automation/workflows/definition.js";

export interface WorkflowRow {
  readonly id: string;
  readonly name: string;
  readonly definition: WorkflowDefinition;
  readonly webhookToken: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export type WorkflowRunStatus = "running" | "waiting" | "paused" | "succeeded" | "failed" | "stopped" | "cancelled";
export type StageStatus = "pending" | "running" | "waiting" | "done" | "failed" | "skipped";

export interface StageState {
  readonly status: StageStatus;
  readonly threadId?: string;
  readonly output?: string;
  readonly answer?: { readonly choice: string; readonly reason?: string; readonly answeredAt: number };
  readonly error?: string;
  readonly startedAt?: number;
  readonly endedAt?: number;
}

export interface WorkflowRunRow {
  readonly id: string;
  readonly workflowId: string;
  readonly title: string;
  /** The definition as it was when the run started: an edit never changes a run already going. */
  readonly definition: WorkflowDefinition;
  readonly payload: unknown;
  readonly trigger: "manual" | "webhook";
  readonly status: WorkflowRunStatus;
  readonly stageIndex: number;
  readonly stages: Readonly<Record<string, StageState>>;
  readonly error: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** What a step of the engine changes on a run. */
export type RunChange = Partial<Pick<WorkflowRunRow, "status" | "stageIndex" | "stages" | "error">>;

type Raw = Record<string, string | number | null>;

function workflowOf(row: Raw): WorkflowRow {
  return {
    id: row["id"] as string,
    name: row["name"] as string,
    definition: JSON.parse(row["definition"] as string) as WorkflowDefinition,
    webhookToken: row["webhook_token"] as string,
    createdAt: row["created_at"] as number,
    updatedAt: row["updated_at"] as number,
  };
}

function runOf(row: Raw): WorkflowRunRow {
  return {
    id: row["id"] as string,
    workflowId: row["workflow_id"] as string,
    title: row["title"] as string,
    definition: JSON.parse(row["definition"] as string) as WorkflowDefinition,
    payload: JSON.parse(row["payload"] as string) as unknown,
    trigger: row["trigger"] as WorkflowRunRow["trigger"],
    status: row["status"] as WorkflowRunStatus,
    stageIndex: row["stage_index"] as number,
    stages: JSON.parse(row["stages"] as string) as Record<string, StageState>,
    error: row["error"] as string | null,
    createdAt: row["created_at"] as number,
    updatedAt: row["updated_at"] as number,
  };
}

/** Recent runs listed at most; older finished ones stay readable by id. */
const RUNS_LISTED = 200;

export class Workflows {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  list(): WorkflowRow[] {
    return (this.#db.prepare("SELECT * FROM workflows ORDER BY name").all() as Raw[]).map(workflowOf);
  }

  get(id: string): WorkflowRow | null {
    const row = this.#db.prepare("SELECT * FROM workflows WHERE id = ?").get(id) as Raw | undefined;
    return row ? workflowOf(row) : null;
  }

  byName(name: string): WorkflowRow | null {
    const row = this.#db.prepare("SELECT * FROM workflows WHERE name = ?").get(name) as Raw | undefined;
    return row ? workflowOf(row) : null;
  }

  save(id: string, definition: WorkflowDefinition, webhookToken: string): WorkflowRow {
    const now = this.#now();
    this.#db
      .prepare(
        `INSERT INTO workflows (id, name, definition, webhook_token, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, definition = excluded.definition, updated_at = excluded.updated_at`,
      )
      .run(id, definition.name, JSON.stringify(definition), webhookToken, now, now);
    return this.get(id)!;
  }

  delete(id: string): void {
    this.#db.prepare("DELETE FROM workflows WHERE id = ?").run(id);
  }

  createRun(run: Omit<WorkflowRunRow, "createdAt" | "updatedAt" | "error">): WorkflowRunRow {
    const now = this.#now();
    this.#db
      .prepare(
        `INSERT INTO workflow_runs (id, workflow_id, title, definition, payload, trigger, status, stage_index, stages, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        run.id,
        run.workflowId,
        run.title,
        JSON.stringify(run.definition),
        JSON.stringify(run.payload ?? null),
        run.trigger,
        run.status,
        run.stageIndex,
        JSON.stringify(run.stages),
        now,
        now,
      );
    return this.getRun(run.id)!;
  }

  getRun(id: string): WorkflowRunRow | null {
    const row = this.#db.prepare("SELECT * FROM workflow_runs WHERE id = ?").get(id) as Raw | undefined;
    return row ? runOf(row) : null;
  }

  /** Newest first, plus every older run still waiting on you. */
  listRuns(): WorkflowRunRow[] {
    const rows = this.#db
      .prepare(
        `SELECT * FROM workflow_runs WHERE id IN (SELECT id FROM workflow_runs ORDER BY created_at DESC LIMIT ${RUNS_LISTED}) OR status = 'waiting'
         ORDER BY created_at DESC, rowid DESC`,
      )
      .all() as Raw[];
    return rows.map(runOf);
  }

  runsWithStatus(status: WorkflowRunStatus): WorkflowRunRow[] {
    return (this.#db.prepare("SELECT * FROM workflow_runs WHERE status = ?").all(status) as Raw[]).map(runOf);
  }

  updateRun(id: string, change: RunChange): WorkflowRunRow {
    const current = this.getRun(id);
    if (!current) throw new Error(`no workflow run ${id}`);
    const next = { ...current, ...change };
    this.#db
      .prepare("UPDATE workflow_runs SET status = ?, stage_index = ?, stages = ?, error = ?, updated_at = ? WHERE id = ?")
      .run(next.status, next.stageIndex, JSON.stringify(next.stages), next.error, this.#now(), id);
    return this.getRun(id)!;
  }
}
