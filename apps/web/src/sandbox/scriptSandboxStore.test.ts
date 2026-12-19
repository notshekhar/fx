import { beforeEach, describe, expect, it } from "vitest";

import { sandboxLanguageForFence } from "./scriptSandbox";
import {
  DEFAULT_SANDBOX_SCRIPT,
  describeExit,
  selectSandboxConsole,
  selectSandboxScript,
  useScriptSandboxStore,
} from "./scriptSandboxStore";

beforeEach(() => {
  useScriptSandboxStore.setState({ scripts: {}, consoles: {} });
});

const state = () => useScriptSandboxStore.getState();

describe("script sandbox store", () => {
  it("starts a sandbox from the starter script and keeps edits per sandbox", () => {
    expect(selectSandboxScript(state(), "a")).toEqual(DEFAULT_SANDBOX_SCRIPT);
    state().seed("a", { language: "javascript", code: "console.log(1)" });
    state().setCode("a", "console.log(2)");
    state().setLanguage("b", "javascript");

    expect(selectSandboxScript(state(), "a")).toEqual({ language: "javascript", code: "console.log(2)" });
    expect(selectSandboxScript(state(), "b")).toEqual({ ...DEFAULT_SANDBOX_SCRIPT, language: "javascript" });
  });

  it("joins output chunks of one stream and ends the run with how it exited", () => {
    state().beginRun("a", "run-1");
    state().appendOutput("run-1", "stdout", "hel");
    state().appendOutput("run-1", "stdout", "lo\n");
    state().appendOutput("run-1", "stderr", "warn\n");
    state().finishRun({ runId: "run-1", type: "exit", code: 0, signal: null, durationMs: 12, truncated: false });

    const output = selectSandboxConsole(state(), "a");
    expect(output.running).toBe(false);
    expect(output.entries.map(({ kind, text }) => [kind, text])).toEqual([
      ["stdout", "hello\n"],
      ["stderr", "warn\n"],
      ["system", "Exited with code 0 in 12 ms"],
    ]);
  });

  it("ignores output from a run that was replaced", () => {
    state().beginRun("a", "run-1");
    state().beginRun("a", "run-2");
    state().appendOutput("run-1", "stdout", "stale\n");
    state().finishRun({ runId: "run-1", type: "exit", code: null, signal: "SIGTERM", durationMs: 5, truncated: false });

    expect(selectSandboxConsole(state(), "a")).toEqual({ runId: "run-2", running: true, entries: [] });
  });

  it("forgets a sandbox's script and console when it is removed", () => {
    state().seed("a", { language: "typescript", code: "1" });
    state().beginRun("a", "run-1");
    state().remove("a");
    expect(state().scripts).toEqual({});
    expect(state().consoles).toEqual({});
  });

  it("says how a run ended", () => {
    expect(describeExit({ code: 1, signal: null, durationMs: 1500, truncated: false })).toBe(
      "Exited with code 1 in 1.5 s",
    );
    expect(describeExit({ code: null, signal: "SIGTERM", durationMs: 40, truncated: false })).toBe("Stopped (40 ms)");
    expect(describeExit({ code: null, signal: "SIGTERM", durationMs: 40, truncated: true })).toBe(
      "Stopped: the script printed more than 1 MB (40 ms)",
    );
  });
});

describe("sandboxLanguageForFence", () => {
  it("maps JS and TS fences and refuses what Node can't run", () => {
    expect(sandboxLanguageForFence("ts")).toBe("typescript");
    expect(sandboxLanguageForFence("TypeScript")).toBe("typescript");
    expect(sandboxLanguageForFence("js")).toBe("javascript");
    expect(sandboxLanguageForFence("mjs")).toBe("javascript");
    expect(sandboxLanguageForFence("tsx")).toBeNull();
    expect(sandboxLanguageForFence("python")).toBeNull();
  });
});
