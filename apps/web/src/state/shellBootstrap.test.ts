import { AVAILABLE_CONNECTION_STATE } from "@loop/runtime/connection";
import { describe, expect, it } from "vitest";

import { type EnvironmentShellProgress, shellsBootstrapped } from "./shellBootstrap";

function waiting(
  connection: Partial<EnvironmentShellProgress["connection"]>,
): EnvironmentShellProgress {
  return {
    hasSnapshot: false,
    connection: { ...AVAILABLE_CONNECTION_STATE, desired: true, ...connection },
  };
}

const LOADED: EnvironmentShellProgress = { ...waiting({ phase: "connected" }), hasSnapshot: true };

describe("shellsBootstrapped", () => {
  it("waits while oren starts, so the empty home screen never blinks", () => {
    expect(shellsBootstrapped([])).toBe(false);
    expect(shellsBootstrapped([waiting({ phase: "available", desired: false })])).toBe(false);
    expect(shellsBootstrapped([waiting({ phase: "connecting", attempt: 1 })])).toBe(false);
    expect(shellsBootstrapped([waiting({ phase: "connected", attempt: 1 })])).toBe(false);
    expect(shellsBootstrapped([LOADED])).toBe(true);
  });

  it("doesn't wait for a computer that can't be reached", () => {
    expect(shellsBootstrapped([LOADED, waiting({ phase: "backoff", attempt: 2 })])).toBe(false);
    expect(shellsBootstrapped([LOADED, waiting({ phase: "backoff", attempt: 3 })])).toBe(true);
    expect(shellsBootstrapped([LOADED, waiting({ phase: "offline" })])).toBe(true);
    expect(shellsBootstrapped([LOADED, waiting({ phase: "blocked" })])).toBe(true);
  });
});
