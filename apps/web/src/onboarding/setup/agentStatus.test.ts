import { describe, expect, test } from "bun:test";

import { actionsFor, arrivedPart, statusText, type AgentStatus } from "./agentStatus";

const idle: AgentStatus = { state: "unknown", authMethods: [] };
const downloading = (downloaded?: number): AgentStatus => ({
  ...idle,
  busy: "Downloading…",
  ...(downloaded === undefined ? {} : { downloaded }),
});

describe("an agent getting ready", () => {
  test("counts its download up, then unpacks", () => {
    expect(statusText(downloading(), false)).toBe("Downloading…");
    expect(statusText(downloading(0.427), false)).toBe("42%");
    expect(statusText(downloading(1), false)).toBe("Unpacking…");
  });

  test("closes the ring only once it has started, not when the last byte is in", () => {
    expect(arrivedPart(downloading(), false)).toBe(0);
    expect(arrivedPart(downloading(1), false)).toBeLessThan(1);
    expect(arrivedPart(idle, true)).toBe(0);
    expect(arrivedPart({ ...idle, state: "signed-out" }, false)).toBe(1);
  });

  test("offers its sign-ins when signed out, and another try after an error", () => {
    const methods = [
      { id: "api-key", name: "API Key", terminal: false },
      { id: "chat-gpt", name: "ChatGPT", terminal: false },
    ];
    expect(actionsFor({ state: "signed-out", authMethods: methods }, false)).toEqual([{ label: "ChatGPT", methodId: "chat-gpt" }]);
    expect(actionsFor({ state: "ready", authMethods: methods }, false)).toEqual([]);
    expect(actionsFor({ ...idle, state: "error", error: "offline" }, false)).toEqual([{ label: "Try again", retry: true }]);
    expect(actionsFor({ state: "signed-out", authMethods: methods }, true)).toEqual([]);
  });
});
