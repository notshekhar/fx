/**
 * What agents are waiting on the person for, across every thread: a
 * permission, a form (a question), a link to open. oren core keeps the list
 * (`session.prompts`) and announces each change as a `prompt` or
 * `prompt-settled` event part; this mirrors it for the thread's prompt cards
 * and the sidebar's "needs you" mark.
 */
import { useSyncExternalStore } from "react";

import { keepReading } from "./everywhere";
import { loopCall, onLoopEvent } from "./transport";

export interface PermissionOption {
  readonly optionId: string;
  readonly name: string;
  readonly kind: "allow_once" | "allow_always" | "reject_once" | "reject_always";
}

interface PromptBase {
  readonly id: string;
  readonly sessionId: string;
  readonly agentId?: string;
  readonly createdAt: number;
}

export interface PermissionPrompt extends PromptBase {
  readonly kind: "permission";
  readonly toolCallId?: string;
  readonly title: string;
  readonly toolKind?: string;
  readonly rawInput?: unknown;
  readonly content?: unknown;
  readonly locations?: unknown;
  readonly options: readonly PermissionOption[];
}

export interface FormPrompt extends PromptBase {
  readonly kind: "form";
  readonly toolCallId?: string;
  readonly message: string;
  readonly schema: unknown;
  readonly meta?: unknown;
}

export interface UrlPrompt extends PromptBase {
  readonly kind: "url";
  readonly message: string;
  readonly url: string;
}

export type Prompt = PermissionPrompt | FormPrompt | UrlPrompt;

export type PromptAnswer =
  | { readonly optionId: string }
  | { readonly action: "accept" | "decline" | "cancel"; readonly content?: Record<string, unknown> };

const EMPTY: readonly Prompt[] = Object.freeze([]);
let bySession: ReadonlyMap<string, readonly Prompt[]> = new Map();
const listeners = new Set<() => void>();
let started = false;

function commit(next: Map<string, readonly Prompt[]>): void {
  bySession = next;
  for (const listener of listeners) listener();
}

function add(prompt: Prompt): void {
  const current = bySession.get(prompt.sessionId) ?? EMPTY;
  if (current.some((item) => item.id === prompt.id)) return;
  const next = new Map(bySession);
  next.set(prompt.sessionId, [...current, prompt]);
  commit(next);
}

function remove(id: string): void {
  for (const [sessionId, prompts] of bySession) {
    if (!prompts.some((prompt) => prompt.id === id)) continue;
    const rest = prompts.filter((prompt) => prompt.id !== id);
    const next = new Map(bySession);
    if (rest.length > 0) next.set(sessionId, rest);
    else next.delete(sessionId);
    commit(next);
    return;
  }
}

/** The whole list, except prompts that came or went while it was on its way. */
function replace(list: readonly Prompt[], changedSince: ReadonlySet<string>): void {
  const newer = [...bySession.values()].flat().filter(({ id }) => changedSince.has(id));
  const next = new Map<string, readonly Prompt[]>();
  for (const prompt of [...list.filter(({ id }) => !changedSince.has(id)), ...newer]) {
    next.set(prompt.sessionId, [...(next.get(prompt.sessionId) ?? EMPTY), prompt]);
  }
  commit(next);
}

function start(): void {
  if (started) return;
  started = true;
  const noteChange = keepReading(() => loopCall<readonly Prompt[]>("session.prompts", {}), replace);
  onLoopEvent((event) => {
    const part = event.part as { type?: unknown; data?: unknown } | null;
    if (part?.type === "prompt") {
      const prompt = part.data as Prompt | undefined;
      if (!prompt?.id) return;
      noteChange(prompt.id);
      add({ ...prompt, sessionId: prompt.sessionId ?? event.sessionId });
    } else if (part?.type === "prompt-settled") {
      const id = (part.data as { id?: unknown } | undefined)?.id;
      if (typeof id !== "string") return;
      noteChange(id);
      remove(id);
    }
  });
}

function subscribe(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The prompts waiting in loop session `sessionId`, oldest first. */
export function usePrompts(sessionId: string | null): readonly Prompt[] {
  return useSyncExternalStore(
    subscribe,
    () => (sessionId ? (bySession.get(sessionId) ?? EMPTY) : EMPTY),
    () => EMPTY,
  );
}

/** The prompts waiting in any thread, by loop session. */
export function usePromptsBySession(): ReadonlyMap<string, readonly Prompt[]> {
  return useSyncExternalStore(subscribe, () => bySession, () => bySession);
}

/** Sends the person's answer; the card leaves when core says it settled. */
export async function respondToPrompt(prompt: Prompt, answer: PromptAnswer): Promise<void> {
  await loopCall("session.respond", { promptId: prompt.id, ...answer });
  remove(prompt.id);
}
