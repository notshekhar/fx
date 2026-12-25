import { describe, expect, test } from "bun:test";

import { KeepAwake, type PowerBlocker } from "./keepAwake.js";

function fakeBlocker() {
  const calls: string[] = [];
  let next = 0;
  const blocker: PowerBlocker = {
    start: (type) => {
      calls.push(`start ${type}`);
      return ++next;
    },
    stop: (id) => void calls.push(`stop ${id}`),
  };
  return { blocker, calls };
}

describe("keeping the Mac awake while agents work", () => {
  test("holds one blocker while any thread runs, and lets go when the last one ends", () => {
    const { blocker, calls } = fakeBlocker();
    const awake = new KeepAwake(blocker);
    awake.status({ sessionId: "a", change: "running", running: true });
    awake.status({ sessionId: "b", change: "running", running: true });
    awake.status({ sessionId: "a", change: "running", running: false });
    expect(awake.holding).toBe(true);
    awake.status({ sessionId: "b", change: "running", running: false });
    expect(awake.holding).toBe(false);
    expect(calls).toEqual(["start prevent-app-suspension", "stop 1"]);
  });

  test("ignores status changes that aren't about running", () => {
    const { blocker, calls } = fakeBlocker();
    const awake = new KeepAwake(blocker);
    awake.status({ sessionId: "a", change: "title" });
    awake.status({ sessionId: "a", change: "running" });
    expect(calls).toEqual([]);
  });

  test("a thread that ends twice doesn't release another's hold", () => {
    const { blocker } = fakeBlocker();
    const awake = new KeepAwake(blocker);
    awake.status({ sessionId: "a", change: "running", running: true });
    awake.status({ sessionId: "b", change: "running", running: false });
    expect(awake.holding).toBe(true);
  });

  test("holds on while another machine is connected, with or without a turn", () => {
    const { blocker, calls } = fakeBlocker();
    const awake = new KeepAwake(blocker);
    awake.inUse(true);
    awake.status({ sessionId: "a", change: "running", running: true });
    awake.status({ sessionId: "a", change: "running", running: false });
    expect(awake.holding).toBe(true);
    awake.inUse(false);
    expect(calls).toEqual(["start prevent-app-suspension", "stop 1"]);
  });
});
