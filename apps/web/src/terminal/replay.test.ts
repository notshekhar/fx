import { describe, expect, it } from "vite-plus/test";

import { shouldHandleTerminalExit, terminalPaint } from "./replay";

describe("terminalPaint", () => {
  it("does nothing when the state has not moved", () => {
    expect(terminalPaint({ buffer: "$ ", version: 3 }, { buffer: "$ ", version: 3 })).toBe(null);
  });

  it("appends only the new output when the buffer grew", () => {
    expect(
      terminalPaint({ buffer: "$ ls", version: 1 }, { buffer: "$ ls\r\na b", version: 2 }),
    ).toEqual({ kind: "append", data: "\r\na b" });
  });

  it("replays the whole buffer onto a surface that has painted nothing yet", () => {
    expect(terminalPaint({ buffer: "", version: 0 }, { buffer: "history", version: 1 })).toEqual({
      kind: "replace",
      data: "history",
    });
  });

  it("repaints when the buffer was replaced by a fresh session", () => {
    expect(
      terminalPaint({ buffer: "old session", version: 4 }, { buffer: "$ ", version: 1 }),
    ).toEqual({ kind: "replace", data: "$ " });
  });

  it("repaints when the screen was cleared", () => {
    expect(terminalPaint({ buffer: "lots", version: 2 }, { buffer: "", version: 3 })).toEqual({
      kind: "replace",
      data: "",
    });
  });
});

describe("shouldHandleTerminalExit", () => {
  it("reacts once to a shell that exited", () => {
    expect(shouldHandleTerminalExit("exited", "running", false)).toBe(true);
    expect(shouldHandleTerminalExit("exited", "running", true)).toBe(false);
  });

  it("counts a session that had already exited when the tab mounted", () => {
    expect(shouldHandleTerminalExit("exited", "closed", false)).toBe(true);
  });

  it("ignores a terminal that has simply not started yet", () => {
    expect(shouldHandleTerminalExit("closed", "closed", false)).toBe(false);
    expect(shouldHandleTerminalExit("running", "closed", false)).toBe(false);
  });
});
