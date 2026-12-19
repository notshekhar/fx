/**
 * Opening, running and stopping Script Sandboxes — the glue between the
 * right panel's tabs, the script store and the desktop's runner.
 */
import type { ScopedThreadRef } from "@loop/contracts";

import { loopSandbox, type LoopSandboxBridge, type SandboxLanguage } from "~/loop/transport";
import { useRightPanelStore } from "~/rightPanelStore";

import { selectSandboxScript, useScriptSandboxStore, type SandboxScript } from "./scriptSandboxStore";

/** Fence languages a chat code block can be opened in the sandbox from. */
const FENCE_LANGUAGES: Record<string, SandboxLanguage> = {
  js: "javascript",
  javascript: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  node: "javascript",
  ts: "typescript",
  typescript: "typescript",
  mts: "typescript",
  cts: "typescript",
};

/** The sandbox language for a fence, or null when the sandbox can't run it (JSX among them). */
export function sandboxLanguageForFence(fenceLanguage: string): SandboxLanguage | null {
  return FENCE_LANGUAGES[fenceLanguage.trim().toLowerCase()] ?? null;
}

/** Whether this shell can run scripts at all. */
export function isScriptSandboxAvailable(): boolean {
  return loopSandbox() !== null;
}

/** A new sandbox tab in the thread's right panel, starting from `script` when given. */
export function openScriptSandbox(threadRef: ScopedThreadRef, script?: SandboxScript): string {
  const sandboxId = crypto.randomUUID();
  if (script) useScriptSandboxStore.getState().seed(sandboxId, script);
  useRightPanelStore.getState().openSandbox(threadRef, sandboxId);
  return sandboxId;
}

let listening: LoopSandboxBridge | null = null;

/** One subscription for every sandbox: events carry their run id, and the store routes them. */
function listenOnce(bridge: LoopSandboxBridge): void {
  if (listening === bridge) return;
  listening = bridge;
  bridge.onEvent((event) => {
    const store = useScriptSandboxStore.getState();
    if (event.type === "output") store.appendOutput(event.runId, event.stream, event.text);
    else store.finishRun(event);
  });
}

/** Runs the sandbox's script in `cwd` (the home folder when null), stopping any run still going. */
export async function runScriptSandbox(sandboxId: string, cwd: string | null): Promise<void> {
  const bridge = loopSandbox();
  if (!bridge) return;
  listenOnce(bridge);
  stopScriptSandbox(sandboxId);
  const store = useScriptSandboxStore.getState();
  const { language, code } = selectSandboxScript(store, sandboxId);
  const runId = crypto.randomUUID();
  store.beginRun(sandboxId, runId);
  try {
    await bridge.run({ runId, language, code, cwd });
  } catch (error) {
    store.appendOutput(runId, "stderr", `${error instanceof Error ? error.message : String(error)}\n`);
    store.finishRun({ runId, type: "exit", code: null, signal: null, durationMs: 0, truncated: false });
  }
}

export function stopScriptSandbox(sandboxId: string): void {
  const console = useScriptSandboxStore.getState().consoles[sandboxId];
  if (console?.running && console.runId) void loopSandbox()?.kill(console.runId);
}

/** The sandbox's tab closed: stop its run and forget its script. */
export function disposeScriptSandbox(sandboxId: string): void {
  stopScriptSandbox(sandboxId);
  useScriptSandboxStore.getState().remove(sandboxId);
}
