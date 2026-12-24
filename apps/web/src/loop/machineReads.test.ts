import { afterAll, beforeAll, expect, test } from "bun:test";

import type { LoopEvent } from "./transport.ts";

/** The preload's bridge, with a machine that can be away. */
const localListeners = new Set<(event: LoopEvent) => void>();
let machines: { id: string; state: string }[] = [];
const globals = globalThis as { window?: unknown; localStorage?: unknown };
const real = { window: globals.window, localStorage: globals.localStorage };
let current: typeof import("./currentMachine.ts");
let transport: typeof import("./transport.ts");
let readFromMachine: typeof import("./machineReads.ts").readFromMachine;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
async function become(states: Record<string, string>): Promise<void> {
  machines = Object.entries(states).map(([id, state]) => ({ id, state }));
  for (const listener of localListeners) listener({ sessionId: "", seq: 0, part: { type: "machines" } } as LoopEvent);
  await settle();
}

beforeAll(async () => {
  globals.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globals.window = {
    loop: {
      call: async (method: string) => (method === "machines.status" ? { machines } : "here"),
      onEvent: (listener: (event: LoopEvent) => void) => {
        localListeners.add(listener);
        return () => localListeners.delete(listener);
      },
      machines: {
        call: async (id: string) => {
          if (machines.find((machine) => machine.id === id)?.state !== "online") throw new Error(`${id} is offline`);
          return id;
        },
        onEvent: () => () => {},
        onWorkspace: () => () => {},
      },
    },
  };
  current = await import("./currentMachine.ts");
  transport = await import("./transport.ts");
  ({ readFromMachine } = await import("./machineReads.ts"));
});
afterAll(() => {
  Object.assign(globals, real);
});

test("a read made before the machine is connected is made again once it is", async () => {
  await become({ studio: "connecting", mini: "connecting" });
  current.pickMachine("studio");
  const answers: string[] = [];
  const stop = readFromMachine(() =>
    transport.loopCall<string>("quota.status").then(
      (answer) => answers.push(answer),
      () => answers.push("failed"),
    ),
  );
  await settle();
  expect(answers).toEqual(["failed"]);
  await become({ studio: "connecting", mini: "online" });
  expect(answers).toEqual(["failed"]);
  await become({ studio: "online", mini: "online" });
  expect(answers).toEqual(["failed", "studio"]);
  await become({ studio: "offline", mini: "online" });
  await become({ studio: "online", mini: "online" });
  expect(answers).toEqual(["failed", "studio", "studio"]);
  stop();
  await become({ studio: "offline", mini: "online" });
  await become({ studio: "online", mini: "online" });
  expect(answers).toHaveLength(3);
});
