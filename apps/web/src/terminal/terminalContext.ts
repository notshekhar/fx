/**
 * Terminal context chips: lines selected in a terminal, waiting in the
 * composer to go out with the next prompt (t3code's terminal contexts).
 *
 * Held per thread and only for this window: a selection is a snapshot of a
 * screen that keeps scrolling, so it is not worth restoring after a reload.
 * On send they become a `<terminal_context>` block after the prompt — the
 * format t3code uses, and the one `<element_context>` already mirrors.
 */
import { scopedThreadKey } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import { create } from "zustand";

export interface TerminalSelection {
  readonly terminalId: string;
  readonly terminalLabel: string;
  /** 1-based, inclusive: the buffer lines the selection covers. */
  readonly lineStart: number;
  readonly lineEnd: number;
  readonly text: string;
}

export interface TerminalContext extends TerminalSelection {
  readonly id: string;
}

/** Big enough for a stack trace, small enough not to swamp the prompt. */
const MAX_CONTEXT_CHARS = 20_000;

interface TerminalContextState {
  readonly byThreadKey: Readonly<Record<string, readonly TerminalContext[]>>;
  add: (threadKey: string, selection: TerminalSelection) => void;
  remove: (threadKey: string, id: string) => void;
  clear: (threadKey: string) => void;
  /** Puts back what a failed send took, as the composer does with its other contexts. */
  restore: (threadKey: string, contexts: readonly TerminalContext[]) => void;
}

let nextId = 0;
const EMPTY: readonly TerminalContext[] = [];

export const useTerminalContextStore = create<TerminalContextState>()((set) => ({
  byThreadKey: {},
  add: (threadKey, selection) => {
    const text = normalizeTerminalText(selection.text).slice(0, MAX_CONTEXT_CHARS);
    if (text === "") return;
    nextId += 1;
    const context: TerminalContext = { ...selection, text, id: `term_ctx_${nextId}` };
    set((state) => ({
      byThreadKey: { ...state.byThreadKey, [threadKey]: [...(state.byThreadKey[threadKey] ?? []), context] },
    }));
  },
  remove: (threadKey, id) =>
    set((state) => ({
      byThreadKey: {
        ...state.byThreadKey,
        [threadKey]: (state.byThreadKey[threadKey] ?? []).filter((context) => context.id !== id),
      },
    })),
  clear: (threadKey) => set((state) => ({ byThreadKey: { ...state.byThreadKey, [threadKey]: [] } })),
  restore: (threadKey, contexts) => set((state) => ({ byThreadKey: { ...state.byThreadKey, [threadKey]: [...contexts] } })),
}));

/** Contexts belong to a real thread: a draft has no terminal to select from. */
export function terminalContextKey(target: ScopedThreadRef | string | null): string | null {
  return target !== null && typeof target === "object" ? scopedThreadKey(target) : null;
}

/** What waits for `threadKey`, read at send time. */
export function pendingTerminalContexts(threadKey: string | null): readonly TerminalContext[] {
  return threadKey ? (useTerminalContextStore.getState().byThreadKey[threadKey] ?? EMPTY) : EMPTY;
}

export function useTerminalContexts(threadKey: string | null): readonly TerminalContext[] {
  return useTerminalContextStore((state) => (threadKey ? (state.byThreadKey[threadKey] ?? EMPTY) : EMPTY));
}

export function normalizeTerminalText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/^\n+|\n+$/g, "");
}

export function terminalContextLabel(context: Pick<TerminalSelection, "terminalLabel" | "lineStart" | "lineEnd">) {
  return context.lineStart === context.lineEnd
    ? `${context.terminalLabel} line ${context.lineStart}`
    : `${context.terminalLabel} lines ${context.lineStart}-${context.lineEnd}`;
}

export function buildTerminalContextBlock(contexts: readonly TerminalContext[]): string {
  if (contexts.length === 0) return "";
  const entries = contexts.map((context) =>
    [`- ${terminalContextLabel(context)}:`, ...context.text.split("\n").map((line) => `  ${line}`)].join("\n"),
  );
  return ["<terminal_context>", entries.join("\n\n"), "</terminal_context>"].join("\n");
}

export function appendTerminalContextsToPrompt(prompt: string, contexts: readonly TerminalContext[]): string {
  const block = buildTerminalContextBlock(contexts);
  if (block === "") return prompt;
  const trimmed = prompt.trim();
  return trimmed === "" ? block : `${trimmed}\n\n${block}`;
}
