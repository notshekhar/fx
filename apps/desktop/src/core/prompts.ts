/**
 * What an agent is waiting on the person for: a permission to run a tool, or
 * an answer to a form (Claude's AskUserQuestion, Codex's request_user_input,
 * an MCP server's elicitation) or a link to open (sign-in, MCP OAuth).
 *
 * Passed through as the agent sent it. Both adapters offer several options
 * of one kind (Claude: "don't ask again for X" and "for X:* commands", both
 * allow_always; Codex: "continue without running it" and "tell Codex what to
 * do differently", both reject_once), so options are answered by their own
 * id, never by kind. Forms keep their JSON schema, companion fields and
 * `_meta` — the renderer draws them (PromptCard).
 *
 * Each prompt goes out as a `prompt` event and leaves with `prompt-settled`.
 * `session.prompts` lists what is open, so a reloaded window shows it again.
 * Stopping the turn answers every open prompt of its thread "cancelled"; a
 * message typed instead of an answer refuses them (`dismissSession`).
 */
import { randomUUID } from "node:crypto";

import type {
  CreateElicitationRequest,
  CreateElicitationResponse,
  PermissionOption,
  RequestPermissionRequest,
  RequestPermissionResponse,
} from "@agentclientprotocol/sdk";
import type { TranscriptEvent } from "@oren/transcript";

interface PromptBase {
  readonly id: string;
  readonly sessionId: string;
  /** The agent that asked, for the notification's title. */
  readonly agentId?: string;
  readonly createdAt: number;
}

/** "May I run this?" — answered with one of the agent's own options. */
export interface PermissionPrompt extends PromptBase {
  readonly kind: "permission";
  readonly toolCallId?: string;
  readonly title: string;
  /** ACP's tool kind: execute, edit, read, fetch, switch_mode… */
  readonly toolKind?: string;
  /** What the tool would run: the command, the file and its change, the plan. */
  readonly rawInput?: unknown;
  readonly content?: unknown;
  readonly locations?: unknown;
  readonly options: readonly PermissionOption[];
}

/** A form to fill in, as a JSON schema. */
export interface FormPrompt extends PromptBase {
  readonly kind: "form";
  readonly toolCallId?: string;
  readonly message: string;
  readonly schema: unknown;
  readonly meta?: unknown;
}

/** A page to open — a sign-in — that the agent finishes on its own. */
export interface UrlPrompt extends PromptBase {
  readonly kind: "url";
  readonly message: string;
  readonly url: string;
  readonly elicitationId?: string;
}

export type Prompt = PermissionPrompt | FormPrompt | UrlPrompt;

/** How the person answered. */
export type PromptAnswer =
  | { readonly optionId: string }
  | { readonly action: "accept" | "decline" | "cancel"; readonly content?: Record<string, unknown> };

/** loop's old four decisions, still accepted by `session.approve`. */
export type Decision = "once" | "always" | "never" | "deny";
const KIND_OF: Record<Decision, PermissionOption["kind"]> = {
  once: "allow_once",
  always: "allow_always",
  never: "reject_always",
  deny: "reject_once",
};

interface Open {
  readonly prompt: Prompt;
  readonly answer: (answer: PromptAnswer | "cancelled") => void;
}

const CANCELLED_PERMISSION: RequestPermissionResponse = { outcome: { outcome: "cancelled" } };

/**
 * "No" to a prompt. A permission takes the agent's last "reject once": Codex
 * offers "continue without running it" then "tell Codex what to do
 * differently", and the second — stop and wait for the person — is what
 * typing instead means. Never "reject always", which would save a rule.
 */
function refusalOf(prompt: Prompt): PromptAnswer | "cancelled" {
  if (prompt.kind === "form") return { action: "decline" };
  if (prompt.kind === "url") return { action: "cancel" };
  const reject = prompt.options.findLast((option) => option.kind === "reject_once");
  return reject ? { optionId: reject.optionId } : "cancelled";
}

export class Prompts {
  readonly #open = new Map<string, Open>();
  readonly #emit: (sessionId: string, event: TranscriptEvent) => void;
  readonly #now: () => number;

  constructor(emit: (sessionId: string, event: TranscriptEvent) => void, now: () => number = Date.now) {
    this.#emit = emit;
    this.#now = now;
  }

  /** The agent asks before running a tool. */
  permission(
    sessionId: string,
    request: RequestPermissionRequest,
    signal: AbortSignal,
    agentId?: string,
  ): Promise<RequestPermissionResponse> {
    const call = request.toolCall;
    const prompt: PermissionPrompt = {
      ...this.#base(sessionId, agentId),
      kind: "permission",
      toolCallId: call.toolCallId,
      title: call.title ?? "Run a tool",
      ...(call.kind ? { toolKind: call.kind } : {}),
      ...(call.rawInput === undefined ? {} : { rawInput: call.rawInput }),
      ...(call.content ? { content: call.content } : {}),
      ...(call.locations ? { locations: call.locations } : {}),
      options: request.options,
    };
    return this.#ask(prompt, signal, (answer) => {
      if (answer === "cancelled" || !("optionId" in answer)) return CANCELLED_PERMISSION;
      if (!request.options.some((option) => option.optionId === answer.optionId)) return CANCELLED_PERMISSION;
      return { outcome: { outcome: "selected", optionId: answer.optionId } };
    });
  }

  /** The agent asks for a form to be filled in, or a page to be opened. */
  elicit(
    sessionId: string,
    request: CreateElicitationRequest,
    signal: AbortSignal,
    agentId?: string,
  ): Promise<CreateElicitationResponse> {
    const record = request as CreateElicitationRequest & Record<string, unknown>;
    const toolCallId = typeof record["toolCallId"] === "string" ? record["toolCallId"] : undefined;
    let prompt: Prompt;
    if (request.mode === "form") {
      prompt = {
        ...this.#base(sessionId, agentId),
        kind: "form",
        ...(toolCallId ? { toolCallId } : {}),
        message: request.message,
        schema: record["requestedSchema"],
        ...(request._meta ? { meta: request._meta } : {}),
      };
    } else if (request.mode === "url" && typeof record["url"] === "string") {
      prompt = {
        ...this.#base(sessionId, agentId),
        kind: "url",
        message: request.message,
        url: record["url"],
        ...(typeof record["elicitationId"] === "string" ? { elicitationId: record["elicitationId"] } : {}),
      };
    } else {
      // A mode oren doesn't know: say so rather than leave the agent waiting.
      return Promise.resolve({ action: "cancel" });
    }
    return this.#ask(prompt, signal, (answer) => {
      if (answer === "cancelled" || !("action" in answer)) return { action: "cancel" };
      if (answer.action === "accept") return { action: "accept", ...(answer.content ? { content: answer.content } : {}) };
      return { action: answer.action };
    });
  }

  /** The agent says a URL elicitation is done (`elicitation/complete`). */
  complete(elicitationId: string): void {
    for (const [id, open] of this.#open) {
      if (open.prompt.kind === "url" && open.prompt.elicitationId === elicitationId) {
        this.#settle(id, { action: "accept" });
      }
    }
  }

  respond(promptId: string, answer: PromptAnswer): void {
    if (!this.#open.has(promptId)) throw new Error(`Unknown promptId: ${promptId}`);
    this.#settle(promptId, answer);
  }

  /** loop's old approval decision: the first option of that kind. */
  decide(promptId: string, decision: Decision): void {
    const open = this.#open.get(promptId);
    if (!open) throw new Error(`Unknown approvalId: ${promptId}`);
    const option = open.prompt.kind === "permission" ? open.prompt.options.find((o) => o.kind === KIND_OF[decision]) : undefined;
    this.#settle(promptId, option ? { optionId: option.optionId } : "cancelled");
  }

  list(sessionId?: string): Prompt[] {
    return [...this.#open.values()].map((open) => open.prompt).filter((prompt) => !sessionId || prompt.sessionId === sessionId);
  }

  /** Answers every open prompt of a session "cancelled": its turn is stopping. */
  cancelSession(sessionId: string): void {
    for (const [id, open] of this.#open) if (open.prompt.sessionId === sessionId) this.#settle(id, "cancelled");
  }

  /**
   * Refuses every open prompt of a session: the person typed a message
   * instead of answering, so the agent hears "no" and reads that message next
   * (the Claude Code terminal does the same). Not "cancelled", which Claude's
   * adapter takes as a failed tool call rather than the person saying no.
   */
  dismissSession(sessionId: string): void {
    for (const [id, open] of this.#open) {
      if (open.prompt.sessionId === sessionId) this.#settle(id, refusalOf(open.prompt));
    }
  }

  #base(sessionId: string, agentId: string | undefined): PromptBase {
    return { id: randomUUID(), sessionId, ...(agentId ? { agentId } : {}), createdAt: this.#now() };
  }

  #ask<T>(prompt: Prompt, signal: AbortSignal, reply: (answer: PromptAnswer | "cancelled") => T): Promise<T> {
    return new Promise<T>((resolve) => {
      this.#open.set(prompt.id, { prompt, answer: (answer) => resolve(reply(answer)) });
      // The agent withdrew it (Codex's auto-resolution, a cancelled turn).
      if (signal.aborted) {
        this.#settle(prompt.id, "cancelled");
        return;
      }
      signal.addEventListener("abort", () => this.#settle(prompt.id, "cancelled"), { once: true });
      this.#emit(prompt.sessionId, { type: "prompt", data: prompt });
    });
  }

  #settle(promptId: string, answer: PromptAnswer | "cancelled"): void {
    const open = this.#open.get(promptId);
    if (!open) return;
    this.#open.delete(promptId);
    open.answer(answer);
    const outcome = answer === "cancelled" ? "cancelled" : "optionId" in answer ? answer.optionId : answer.action;
    this.#emit(open.prompt.sessionId, { type: "prompt-settled", data: { id: promptId, outcome } });
  }
}
