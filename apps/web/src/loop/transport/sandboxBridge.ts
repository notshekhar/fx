/** What the Script Sandbox runs a snippet as. */
export type SandboxLanguage = "javascript" | "typescript";

/** A running snippet's output, or its end (desktop workspace/sandbox.ts). */
export type SandboxEvent =
  | { readonly runId: string; readonly type: "output"; readonly stream: "stdout" | "stderr"; readonly text: string }
  | {
      readonly runId: string;
      readonly type: "exit";
      readonly code: number | null;
      readonly signal: string | null;
      readonly durationMs: number;
      readonly truncated: boolean;
    };

/** Runs Script Sandbox snippets on oren's own Node. Desktop only. */
export interface LoopSandboxBridge {
  run(input: {
    runId: string;
    language: SandboxLanguage;
    code: string;
    cwd: string | null;
  }): Promise<{ runId: string }>;
  kill(runId: string): Promise<void>;
  onEvent(listener: (event: SandboxEvent) => void): () => void;
}
