import { describe, expect, it } from "vite-plus/test";

import { TerminalSessionSnapshot, ThreadId } from "@loop/contracts";

import { applyTerminalAttachStreamEvent, EMPTY_TERMINAL_BUFFER_STATE } from "./terminalSession.ts";

const TARGET = {
  threadId: ThreadId.make("thread-1"),
  terminalId: "term-1",
} as const;

const BASE_SNAPSHOT: TerminalSessionSnapshot = {
  threadId: TARGET.threadId,
  terminalId: TARGET.terminalId,
  cwd: "/repo",
  worktreePath: null,
  status: "running",
  pid: 123,
  history: "hello",
  exitCode: null,
  exitSignal: null,
  label: "Terminal 1",
  updatedAt: "2026-04-01T00:00:00.000Z",
};

describe("terminal session reducers", () => {
  it("reduces attach snapshots and output without an imperative session manager", () => {
    const snapshot = applyTerminalAttachStreamEvent(EMPTY_TERMINAL_BUFFER_STATE, {
      type: "snapshot",
      snapshot: BASE_SNAPSHOT,
    });
    const output = applyTerminalAttachStreamEvent(
      snapshot,
      {
        type: "output",
        threadId: TARGET.threadId,
        terminalId: TARGET.terminalId,
        data: " world",
      },
      8,
    );

    expect(output).toMatchObject({
      buffer: "lo world",
      status: "running",
      error: null,
      version: 2,
    });
  });

  it("replaces the buffer when a restarted shell sends a fresh snapshot", () => {
    const running = applyTerminalAttachStreamEvent(EMPTY_TERMINAL_BUFFER_STATE, {
      type: "snapshot",
      snapshot: { ...BASE_SNAPSHOT, history: "old session" },
    });
    const restarted = applyTerminalAttachStreamEvent(running, {
      type: "snapshot",
      snapshot: { ...BASE_SNAPSHOT, history: "$ " },
    });

    expect(restarted.buffer).toBe("$ ");
  });

  it("marks an exited shell without dropping its scrollback", () => {
    const running = applyTerminalAttachStreamEvent(EMPTY_TERMINAL_BUFFER_STATE, {
      type: "snapshot",
      snapshot: BASE_SNAPSHOT,
    });
    const exited = applyTerminalAttachStreamEvent(running, {
      type: "exited",
      threadId: TARGET.threadId,
      terminalId: TARGET.terminalId,
      exitCode: 0,
      exitSignal: null,
    });

    expect(exited).toMatchObject({ buffer: "hello", status: "exited", version: 2 });
  });

  it("caps retained output by UTF-8 byte length", () => {
    const state = applyTerminalAttachStreamEvent(
      EMPTY_TERMINAL_BUFFER_STATE,
      {
        type: "output",
        threadId: TARGET.threadId,
        terminalId: TARGET.terminalId,
        data: "🙂🙂",
      },
      4,
    );

    expect(state.buffer).toBe("🙂");
  });
});
