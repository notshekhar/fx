/**
 * An agent asking before it runs a tool, as loop's approval prompt.
 *
 * ACP offers options by kind (allow once/always, reject once/always); the
 * renderer offers loop's four decisions. Each option becomes the decision of
 * the same meaning, the prompt goes out as an `approval` event, and the
 * person's decision comes back through `session.approve` as the option the
 * agent offered. Cancelling the turn answers every open prompt "cancelled".
 */
import { randomUUID } from "node:crypto";

import type {
  PermissionOptionKind,
  RequestPermissionRequest,
  RequestPermissionResponse,
} from "@agentclientprotocol/sdk";
import type { TranscriptEvent } from "@fx/transcript";

export type Decision = "once" | "always" | "never" | "deny";

const DECISION_OF: Record<PermissionOptionKind, Decision> = {
  allow_once: "once",
  allow_always: "always",
  reject_always: "never",
  reject_once: "deny",
};

/** The order the renderer lays choices out in. */
const DECISION_ORDER: readonly Decision[] = ["deny", "never", "always", "once"];

interface Pending {
  readonly sessionId: string;
  readonly optionFor: Map<Decision, string>;
  readonly resolve: (response: RequestPermissionResponse) => void;
}

const CANCELLED: RequestPermissionResponse = { outcome: { outcome: "cancelled" } };

export class Approvals {
  readonly #pending = new Map<string, Pending>();
  readonly #emit: (sessionId: string, event: TranscriptEvent) => void;

  constructor(emit: (sessionId: string, event: TranscriptEvent) => void) {
    this.#emit = emit;
  }

  request(sessionId: string, request: RequestPermissionRequest, signal: AbortSignal): Promise<RequestPermissionResponse> {
    const approvalId = randomUUID();
    const optionFor = new Map(request.options.map((option) => [DECISION_OF[option.kind], option.optionId]));
    const labelFor = new Map(request.options.map((option) => [DECISION_OF[option.kind], option.name]));
    const title = request.toolCall.title ?? "Run a tool";
    return new Promise((resolve) => {
      this.#pending.set(approvalId, { sessionId, optionFor, resolve });
      signal.addEventListener("abort", () => this.#settle(approvalId, CANCELLED), { once: true });
      this.#emit(sessionId, {
        type: "approval",
        data: {
          approvalId,
          kind: "tool",
          command: title,
          title,
          patterns: [],
          choices: DECISION_ORDER.filter((decision) => optionFor.has(decision)).map((decision) => ({
            decision,
            label: labelFor.get(decision) ?? decision,
            description: "",
          })),
        },
      });
    });
  }

  decide(approvalId: string, decision: Decision): void {
    const pending = this.#pending.get(approvalId);
    if (!pending) throw new Error(`Unknown approvalId: ${approvalId}`);
    const optionId = pending.optionFor.get(decision);
    this.#settle(approvalId, optionId ? { outcome: { outcome: "selected", optionId } } : CANCELLED, decision);
  }

  /** Answers every open prompt of a session "cancelled": its turn is stopping. */
  cancelSession(sessionId: string): void {
    for (const [approvalId, pending] of this.#pending) {
      if (pending.sessionId === sessionId) this.#settle(approvalId, CANCELLED);
    }
  }

  #settle(approvalId: string, response: RequestPermissionResponse, decision?: Decision): void {
    const pending = this.#pending.get(approvalId);
    if (!pending) return;
    this.#pending.delete(approvalId);
    pending.resolve(response);
    this.#emit(pending.sessionId, { type: "approval-settled", data: { approvalId, ...(decision ? { decision } : {}) } });
  }
}
