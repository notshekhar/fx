/**
 * Workflows as the Workflows page sees them: definitions to save and delete,
 * runs to start, answer, resume and cancel, and each workflow's webhook,
 * whose JSON body becomes the run's `payload`.
 */
import type { Store, WorkflowRow, WorkflowRunRow } from "../../store/index.js";
import type { IncomingWebhook, WebhookAnswer } from "../webhookTrigger.js";
import { NOT_FOUND } from "../webhookTrigger.js";
import { sameSecret } from "../webhookChecks.js";
import { parseDefinition } from "./definition.js";
import type { WorkflowEngine } from "./engine.js";

export const WORKFLOW_HOOK_PREFIX = "/hooks/workflows";

export type WorkflowView = Omit<WorkflowRow, "webhookToken"> & { readonly webhook: { readonly path: string; readonly url: string | null } };

export interface WorkflowServiceDeps {
  readonly store: Store;
  readonly engine: WorkflowEngine;
  readonly changed: () => void;
  readonly webhookUrl: (path: string) => string | null;
  readonly newToken: () => string;
}

export class WorkflowService {
  readonly #deps: WorkflowServiceDeps;

  constructor(deps: WorkflowServiceDeps) {
    this.#deps = deps;
  }

  list(): WorkflowView[] {
    return this.#deps.store.workflows.list().map((workflow) => this.#view(workflow));
  }

  /** Saves a definition (JSON text or an object); a new name makes a new workflow. */
  save(source: unknown, id?: string): WorkflowView {
    const definition = parseDefinition(source);
    const { workflows } = this.#deps.store;
    const existing = id ? workflows.get(id) : null;
    if (id && !existing) throw new Error("This workflow no longer exists.");
    const clash = workflows.byName(definition.name);
    if (clash && clash.id !== id) throw new Error(`A workflow called "${definition.name}" already exists.`);
    const saved = workflows.save(existing?.id ?? crypto.randomUUID(), definition, existing?.webhookToken ?? this.#deps.newToken());
    this.#deps.changed();
    return this.#view(saved);
  }

  /** Deleting a workflow deletes its runs; their threads stay. */
  delete(id: string): void {
    this.#deps.store.workflows.delete(id);
    this.#deps.changed();
  }

  runs(): WorkflowRunRow[] {
    return this.#deps.store.workflows.listRuns();
  }

  run(runId: string): WorkflowRunRow {
    const run = this.#deps.store.workflows.getRun(runId);
    if (!run) throw new Error("This workflow run no longer exists.");
    return run;
  }

  deliver(workflowId: string, token: string, request: IncomingWebhook): WebhookAnswer {
    const workflow = this.#deps.store.workflows.get(workflowId);
    if (!workflow || !sameSecret(token, workflow.webhookToken)) return NOT_FOUND;
    const payload = parsePayload(new TextDecoder().decode(request.body));
    if (!payload) return { status: 400, body: { error: "invalid_request", problem: "The body must be JSON." } };
    const run = this.#deps.engine.start(workflowId, payload.value, "webhook");
    return { status: 202, body: { runId: run.id } };
  }

  #view(workflow: WorkflowRow): WorkflowView {
    const { webhookToken, ...rest } = workflow;
    const path = `${WORKFLOW_HOOK_PREFIX}/${encodeURIComponent(workflow.id)}/${webhookToken}`;
    return { ...rest, webhook: { path, url: this.#deps.webhookUrl(path) } };
  }
}

/** An empty body is a null payload; anything else must be JSON. */
function parsePayload(text: string): { readonly value: unknown } | null {
  if (text.trim() === "") return { value: null };
  try {
    return { value: JSON.parse(text) as unknown };
  } catch {
    return null;
  }
}
