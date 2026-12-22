import { afterAll, beforeAll, expect, test } from "bun:test";

import { hostOfEnvironment, machineHost } from "./machineHost.ts";
import { subscribeMachines, type MachinesStatus } from "./machines.ts";
import { defaultLoopHost, onLoopEvent, type LoopEvent } from "./transport.ts";

/** The preload's bridge, with one machine paired. */
const calls: unknown[][] = [];
const localListeners = new Set<(event: LoopEvent) => void>();
const machineListeners = new Set<(machineId: string, event: LoopEvent) => void>();
const workspaceListeners = new Set<(machineId: string, channel: string, payload: unknown) => void>();
let state = "offline";

const listenIn =
  <T>(set: Set<T>) =>
  (listener: T) => {
    set.add(listener);
    return () => set.delete(listener);
  };

const status = () => ({ machines: [{ id: "studio", name: "studio", host: "studio", state }] }) as unknown as MachinesStatus;
const globals = globalThis as { window?: unknown };
const realWindow = globals.window;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
async function become(next: string): Promise<void> {
  state = next;
  for (const listener of localListeners) listener({ sessionId: "", seq: 0, part: { type: "machines" } });
  await settle();
}

beforeAll(async () => {
  globals.window = {
    loop: {
      call: async (method: string) => (method === "machines.status" ? status() : { from: "here" }),
      onEvent: listenIn(localListeners),
      machines: {
        call: async (...args: unknown[]) => {
          calls.push(args);
          return { from: "studio" };
        },
        onEvent: listenIn(machineListeners),
        onWorkspace: listenIn(workspaceListeners),
      },
    },
  };
  subscribeMachines(() => {});
  await settle();
});
afterAll(() => {
  globals.window = realWindow;
});

test("calls, files and terminals go to the machine, with the folder as a parameter", async () => {
  const host = machineHost("studio");
  expect(await host.call<unknown>("git.commits", { limit: 1 }, "/work")).toEqual({ from: "studio" });
  await host.git()!.status("/work");
  expect(calls).toEqual([
    ["studio", "git.commits", { cwd: "/work", limit: 1 }],
    ["studio", "workspace.git.status", { cwd: "/work" }],
  ]);
});

test("a host hears only its own machine; thread listeners hear every one", () => {
  const own: unknown[] = [];
  const every: unknown[] = [];
  const output: unknown[] = [];
  const stops = [
    machineHost("studio").onEvent((event) => own.push(event.sessionId)),
    onLoopEvent((event) => every.push(event.sessionId)),
    machineHost("studio").pty()!.onOutput((chunk) => output.push(chunk)),
  ];
  for (const [from, sessionId] of [["studio", "a"], ["mini", "b"]] as const) {
    for (const listener of machineListeners) listener(from, { sessionId, seq: 0, part: {} });
    for (const listener of workspaceListeners) listener(from, "loop:terminal", from);
  }
  for (const listener of localListeners) listener({ sessionId: "c", seq: 0, part: {} });
  stops.forEach((stop) => stop());
  expect(own).toEqual(["a"]);
  expect(every).toEqual(["a", "b", "c"]);
  expect(output).toEqual(["studio"]);
});

test("it reports open each time the machine comes back, and never closed", async () => {
  const heard: string[] = [];
  const stop = machineHost("studio").onConnectionChange((change) => heard.push(change));
  await become("online");
  await become("online");
  await become("offline");
  await become("online");
  stop();
  expect(heard).toEqual(["open", "open"]);
});

test("a folder is read on the machine its environment is", () => {
  expect(hostOfEnvironment("studio")).toBe(machineHost("studio"));
  expect(hostOfEnvironment("primary")).toBe(defaultLoopHost);
  expect(hostOfEnvironment(null)).toBe(defaultLoopHost);
});
