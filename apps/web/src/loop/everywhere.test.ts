import { afterAll, beforeAll, expect, test } from "bun:test";

import { keepReading } from "./everywhere.ts";
import { subscribeMachines } from "./machines.ts";
import type { LoopEvent } from "./transport.ts";

const globals = globalThis as { window?: unknown };
const realWindow = globals.window;
const listeners = new Set<(event: LoopEvent) => void>();
let state = "offline";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
async function become(next: string): Promise<void> {
  state = next;
  for (const listener of listeners) listener({ sessionId: "", seq: 0, part: { type: "machines" } });
  await settle();
}

beforeAll(async () => {
  globals.window = {
    loop: {
      call: async () => ({ machines: [{ id: "studio", name: "studio", host: "studio", state }] }),
      onEvent: (listener: (event: LoopEvent) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      machines: { call: async () => null, onEvent: () => () => {}, onWorkspace: () => () => {} },
    },
  };
  subscribeMachines(() => {});
  await settle();
});
afterAll(() => {
  globals.window = realWindow;
});

test("a list is read again when a machine comes back, and news heard meanwhile wins over the answer", async () => {
  let answer = Promise.withResolvers<string>();
  const applied: [string, string[]][] = [];
  const noteChange = keepReading(
    () => answer.promise,
    (value, changedSince) => applied.push([value, [...changedSince]]),
  );
  answer.resolve("first");
  await settle();
  expect(applied).toEqual([["first", []]]);

  answer = Promise.withResolvers<string>();
  noteChange("before the machine was back");
  await become("online");
  noteChange("while it was read");
  answer.resolve("second");
  await settle();
  expect(applied[1]).toEqual(["second", ["while it was read"]]);
});
