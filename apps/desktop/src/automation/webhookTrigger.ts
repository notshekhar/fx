/**
 * A request to a scheduled task's webhook URL, checked in t3code's order:
 * the URL's token, the task switched on, the HMAC signature, the rate
 * limit, the filters — then the prompt is filled from the request and run.
 * Every request that reaches a task is kept in its Deliveries (redacted).
 */
import type { DeliveryOutcome, ScheduledTaskRow, Store } from "../store/index.js";
import type { TaskDispatcher } from "./taskDispatch.js";
import { failedFilter, sameSecret, verifySignature } from "./webhookChecks.js";
import { redactHeaders, renderWebhookPrompt, type WebhookRequest } from "./webhookTemplate.js";

export interface IncomingWebhook {
  readonly method: string;
  readonly path: string;
  readonly query: string;
  /** Lower-cased names, cookies left out. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Uint8Array;
}

export interface WebhookAnswer {
  readonly status: number;
  readonly body: Record<string, string>;
}

/** t3code's limit: a sender stuck in a loop can't start more than this many runs a minute. */
export const WEBHOOK_RATE_LIMIT_PER_MINUTE = 60;
/** How much of a request body a delivery keeps for Deliveries. */
const DELIVERY_BODY_LIMIT = 64 * 1024;

export const NOT_FOUND: WebhookAnswer = { status: 404, body: { error: "hook_not_found" } };

const ANSWERS: Record<Exclude<DeliveryOutcome, "accepted" | "filtered">, WebhookAnswer> = {
  disabled: { status: 409, body: { error: "hook_disabled" } },
  rejected_signature: { status: 401, body: { error: "invalid_signature" } },
  rate_limited: { status: 429, body: { error: "rate_limited" } },
  dispatch_failed: { status: 500, body: { error: "internal_error" } },
};

export interface TriggerDeps {
  readonly store: Store;
  readonly dispatcher: TaskDispatcher;
  readonly now: () => number;
  readonly changed: () => void;
}

export function triggerTaskWebhook(deps: TriggerDeps, taskId: string, token: string, request: IncomingWebhook): WebhookAnswer {
  const task = deps.store.scheduledTasks.get(taskId);
  if (!task || task.schedule.type !== "webhook" || !task.webhookToken || !sameSecret(token, task.webhookToken)) return NOT_FOUND;
  const textRequest: WebhookRequest = { ...request, bodyText: new TextDecoder().decode(request.body) };
  const record = deliveryRecorder(deps, task, textRequest);
  const verified = task.schedule.signature !== null && signatureMatches(task, request);
  if (!task.enabled) return record("disabled", verified);
  if (task.schedule.signature !== null && !verified) return record("rejected_signature", false);
  if (deps.store.scheduledTasks.acceptedSince(task.id, deps.now() - 60_000) >= WEBHOOK_RATE_LIMIT_PER_MINUTE) return record("rate_limited", verified);
  const failed = failedFilter(task.schedule.filters ?? [], textRequest);
  if (failed) return record("filtered", verified, { error: failed });
  const rendered = renderWebhookPrompt(task.prompt, textRequest, crypto.randomUUID().replaceAll("-", ""));
  try {
    deps.dispatcher.dispatch(task, "webhook", rendered.prompt, null);
  } catch (error) {
    return record("dispatch_failed", verified, { error: error instanceof Error ? error.message : String(error) });
  }
  return record("accepted", verified, { prompt: rendered.prompt, missing: rendered.missing });
}

function signatureMatches(task: ScheduledTaskRow, request: IncomingWebhook): boolean {
  if (task.schedule.type !== "webhook" || !task.schedule.signature || !task.webhookSecret) return false;
  return verifySignature({ signature: task.schedule.signature, secret: task.webhookSecret, headers: request.headers, body: request.body });
}

type RecordDelivery = (
  outcome: DeliveryOutcome,
  verified: boolean,
  extra?: { readonly error?: string; readonly prompt?: string; readonly missing?: readonly string[] },
) => WebhookAnswer;

function deliveryRecorder(deps: TriggerDeps, task: ScheduledTaskRow, request: WebhookRequest): RecordDelivery {
  return (outcome, verified, extra = {}) => {
    const id = crypto.randomUUID();
    deps.store.scheduledTasks.addDelivery({
      id,
      taskId: task.id,
      receivedAt: deps.now(),
      method: request.method,
      outcome,
      signatureVerified: verified,
      headers: redactHeaders(request.headers),
      body: request.bodyText.slice(0, DELIVERY_BODY_LIMIT),
      renderedPrompt: extra.prompt ?? null,
      missing: extra.missing ?? [],
      error: extra.error ?? null,
    });
    deps.changed();
    if (outcome === "accepted" || outcome === "filtered") return { status: 202, body: { deliveryId: id, outcome } };
    return ANSWERS[outcome];
  };
}
