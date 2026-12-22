/**
 * Every Script Sandbox's script and console, keyed by sandbox id (the tab's
 * `resourceId`, see rightPanelStore.ts).
 *
 * Scripts persist, so a sandbox left open keeps what was written in it across
 * a reload. Consoles do not: they describe processes, and a process does not
 * survive the reload that would bring its output back.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";
import type { SandboxEvent, SandboxLanguage } from "~/loop/transport";

export interface SandboxScript {
  readonly language: SandboxLanguage;
  readonly code: string;
}

export type ConsoleEntryKind = "stdout" | "stderr" | "system";

export interface ConsoleEntry {
  readonly id: number;
  readonly kind: ConsoleEntryKind;
  readonly text: string;
}

export interface SandboxConsole {
  /** The run that is going, or the last one; output from any other run is stale. */
  readonly runId: string | null;
  readonly running: boolean;
  readonly entries: readonly ConsoleEntry[];
}

type ExitEvent = Extract<SandboxEvent, { type: "exit" }>;

interface ScriptSandboxState {
  scripts: Record<string, SandboxScript>;
  consoles: Record<string, SandboxConsole>;
  seed: (sandboxId: string, script: SandboxScript) => void;
  setCode: (sandboxId: string, code: string) => void;
  setLanguage: (sandboxId: string, language: SandboxLanguage) => void;
  remove: (sandboxId: string) => void;
  clearConsole: (sandboxId: string) => void;
  beginRun: (sandboxId: string, runId: string) => void;
  appendOutput: (runId: string, kind: ConsoleEntryKind, text: string) => void;
  finishRun: (event: ExitEvent) => void;
}

export const DEFAULT_SANDBOX_SCRIPT: SandboxScript = {
  language: "typescript",
  code: [
    "// Write JavaScript or TypeScript, then press ⌘↵ (Ctrl+Enter) to run it.",
    "// It runs on Node in this project's folder, so node: modules and relative paths work.",
    "const greeting: string = \"hello from oren\";",
    "console.log(greeting);",
    "",
  ].join("\n"),
};

const EMPTY_CONSOLE: SandboxConsole = { runId: null, running: false, entries: [] };

let nextEntryId = 1;

/** Output chunks of one stream join the entry before them, so a chatty script stays a few DOM nodes. */
function appendEntry(entries: readonly ConsoleEntry[], kind: ConsoleEntryKind, text: string): ConsoleEntry[] {
  const last = entries.at(-1);
  if (last && last.kind === kind && kind !== "system") {
    return [...entries.slice(0, -1), { ...last, text: last.text + text }];
  }
  return [...entries, { id: nextEntryId++, kind, text }];
}

/** The line the console ends a run with. */
export function describeExit(event: Pick<ExitEvent, "code" | "signal" | "durationMs" | "truncated">): string {
  const took = event.durationMs < 1000 ? `${event.durationMs} ms` : `${(event.durationMs / 1000).toFixed(1)} s`;
  if (event.truncated) return `Stopped: the script printed more than 1 MB (${took})`;
  if (event.signal) return `Stopped (${took})`;
  return `Exited with code ${event.code ?? "?"} in ${took}`;
}

function withConsole(
  consoles: Record<string, SandboxConsole>,
  runId: string,
  update: (console: SandboxConsole) => SandboxConsole,
): Record<string, SandboxConsole> {
  const entry = Object.entries(consoles).find(([, console]) => console.runId === runId);
  if (!entry) return consoles;
  return { ...consoles, [entry[0]]: update(entry[1]) };
}

export const useScriptSandboxStore = create<ScriptSandboxState>()(
  persist(
    (set) => ({
      scripts: {},
      consoles: {},
      seed: (sandboxId, script) => set((state) => ({ scripts: { ...state.scripts, [sandboxId]: script } })),
      setCode: (sandboxId, code) =>
        set((state) => {
          const script = state.scripts[sandboxId] ?? DEFAULT_SANDBOX_SCRIPT;
          return { scripts: { ...state.scripts, [sandboxId]: { ...script, code } } };
        }),
      setLanguage: (sandboxId, language) =>
        set((state) => {
          const script = state.scripts[sandboxId] ?? DEFAULT_SANDBOX_SCRIPT;
          return { scripts: { ...state.scripts, [sandboxId]: { ...script, language } } };
        }),
      remove: (sandboxId) =>
        set((state) => {
          const { [sandboxId]: _script, ...scripts } = state.scripts;
          const { [sandboxId]: _console, ...consoles } = state.consoles;
          return { scripts, consoles };
        }),
      clearConsole: (sandboxId) =>
        set((state) => {
          const console = state.consoles[sandboxId];
          if (!console) return state;
          return { consoles: { ...state.consoles, [sandboxId]: { ...console, entries: [] } } };
        }),
      beginRun: (sandboxId, runId) =>
        set((state) => ({
          consoles: { ...state.consoles, [sandboxId]: { runId, running: true, entries: [] } },
        })),
      appendOutput: (runId, kind, text) =>
        set((state) => ({
          consoles: withConsole(state.consoles, runId, (console) => ({
            ...console,
            entries: appendEntry(console.entries, kind, text),
          })),
        })),
      finishRun: (event) =>
        set((state) => ({
          consoles: withConsole(state.consoles, event.runId, (console) => ({
            ...console,
            running: false,
            entries: appendEntry(console.entries, "system", describeExit(event)),
          })),
        })),
    }),
    {
      name: "oren:script-sandbox:v1",
      version: 1,
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({ scripts: state.scripts }),
    },
  ),
);

/** A sandbox's script, or the starter one before anything was written. */
export function selectSandboxScript(state: ScriptSandboxState, sandboxId: string): SandboxScript {
  return state.scripts[sandboxId] ?? DEFAULT_SANDBOX_SCRIPT;
}

export function selectSandboxConsole(state: ScriptSandboxState, sandboxId: string): SandboxConsole {
  return state.consoles[sandboxId] ?? EMPTY_CONSOLE;
}
