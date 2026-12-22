import { scopeThreadRef } from "@loop/runtime/environment";
import { type EnvironmentId, ThreadId } from "@loop/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { selectThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import { runInThreadTerminal, showThreadTerminal, terminalCommandOf } from "./terminalRuns";

const globals = globalThis as { window?: Window & typeof globalThis };
const hadWindow = globals.window !== undefined;
let calls: [string, ...unknown[]][];
let live: Set<string>;

beforeEach(() => {
  calls = [];
  live = new Set();
  globals.window ??= globals as unknown as Window & typeof globalThis;
  useRightPanelStore.setState({ byThreadKey: {} });
  const pty = {
    open: async (input: { terminalId: string; cwd: string }) => {
      live.add(input.terminalId);
      calls.push(["open", input.cwd]);
    },
    write: async (_threadId: string, _terminalId: string, data: string) => void calls.push(["write", data]),
    snapshot: async (_threadId: string, terminalId: string) => (live.has(terminalId) ? { status: "running" } : null),
  };
  window.loop = {
    call: (method: string) => {
      calls.push([method]);
      if (method === "session.create") return Promise.resolve({ sessionId: "made" });
      return Promise.resolve(method === "session.get" ? { worktreePath: "/wt/one" } : {});
    },
    onEvent: () => () => {},
    anchorCwd: () => Promise.resolve(undefined),
    pty,
  } as unknown as NonNullable<typeof window.loop>;
});
afterEach(() => {
  delete window.loop;
  if (!hadWindow) delete globals.window;
});

const threadRef = (id: string) => scopeThreadRef("primary" as EnvironmentId, ThreadId.make(id));
const panelOf = (id: string) => selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef(id));

describe("terminalCommandOf", () => {
  it("reads the command after a leading !", () => {
    expect(["!ls", "  ! git status ", "!a &&\n  b"].map(terminalCommandOf)).toEqual(["ls", "git status", "a &&\n  b"]);
  });
  it("leaves ordinary messages alone", () => {
    expect(["!", "hi!", "!!! wow", "![shot](a.png)", "run !ls", ""].map(terminalCommandOf)).toEqual([null, null, null, null, null, null]);
  });
});

describe("a command from the input", () => {
  it("runs in a terminal of its own, whose tab waits without opening the panel", async () => {
    await runInThreadTerminal({ threadRef: threadRef("t1"), command: "bun test", cwd: "/repo", bootstrap: undefined });
    expect(calls).toEqual([["session.noteTerminal"], ["open", "/repo"], ["write", "bun test\r"]]);
    const panel = panelOf("t1");
    expect(panel.isOpen).toBe(false);
    expect(panel.surfaces).toMatchObject([{ kind: "terminal", title: "bun test" }]);
  });

  it("makes a draft's thread first, and runs in its new worktree", async () => {
    const createThread = { projectId: "/repo", modelSelection: { instanceId: "codex", model: "codex/default" }, branch: null, worktreePath: null };
    const bootstrap = { createThread, prepareWorktree: { projectCwd: "/repo", baseBranch: "main" } } as never;
    await runInThreadTerminal({ threadRef: threadRef("draft-1"), command: "ls", cwd: "/repo", bootstrap });
    expect(calls.map(([name]) => name)).toEqual(["session.create", "session.get", "session.noteTerminal", "open", "write"]);
    expect(calls).toContainEqual(["open", "/wt/one"]);
  });

  it("is only shown again while its shell lives, and typed but not run once it is gone", async () => {
    const run = { terminalId: "run-1", command: "git push" };
    live.add("run-1");
    await showThreadTerminal(threadRef("t1"), run, "/repo");
    expect(calls).toEqual([]);
    expect(panelOf("t1")).toMatchObject({ isOpen: true, activeSurfaceId: "terminal:run-1" });
    live.clear();
    await showThreadTerminal(threadRef("t1"), run, "/repo");
    expect(calls).toEqual([["open", "/repo"], ["write", "git push"]]);
    expect(panelOf("t1").surfaces).toHaveLength(1);
  });
});
