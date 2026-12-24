import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

import type { LoopEvent } from "./transport.ts";

/** The preload's bridge with one machine paired, and a place to keep the pick. */
const calls: string[] = [];
const localListeners = new Set<(event: LoopEvent) => void>();
const machineListeners = new Set<(machineId: string, event: LoopEvent) => void>();
let paired: unknown[] = [];
const stored = new Map<string, string>();
let answers: (() => void)[] = [];

const listenIn =
  <T>(set: Set<T>) =>
  (listener: T) => {
    set.add(listener);
    return () => set.delete(listener);
  };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const news = (type: string) => ({ sessionId: "", seq: 0, part: { type } }) as LoopEvent;

const globals = globalThis as { window?: unknown; localStorage?: unknown };
const real = { window: globals.window, localStorage: globals.localStorage };
let machine: typeof import("./currentMachine.ts");
let transport: typeof import("./transport.ts");
let workspace: typeof import("../database/workspaceStore.ts").useDatabaseWorkspace;
let openTabIds: typeof import("../database/workspaceStore.ts").openTabIds;

const localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
};

beforeAll(async () => {
  stored.set("loop:sidebar:computer", '"studio"');
  globals.localStorage = localStorage;
  globals.window = {
    localStorage,
    loop: {
      call: async (method: string) => {
        if (method === "machines.status") return { machines: paired };
        calls.push(`here ${method}`);
        return "here";
      },
      onEvent: listenIn(localListeners),
      machines: {
        call: async (machineId: string, method: string) => {
          calls.push(`${machineId} ${method}`);
          await new Promise<void>((resolve) => answers.push(resolve));
          return machineId;
        },
        onEvent: listenIn(machineListeners),
        onWorkspace: listenIn(new Set()),
      },
    },
  };
  machine = await import("./currentMachine.ts");
  transport = await import("./transport.ts");
  ({ useDatabaseWorkspace: workspace, openTabIds } = await import("../database/workspaceStore.ts"));
});
beforeEach(() => {
  calls.length = 0;
  answers = [];
});
afterAll(() => {
  Object.assign(globals, real);
});

test("the machine picked last is this one until it is known, then it is", async () => {
  expect(machine.currentMachineId()).toBeNull();
  const went: unknown[] = [];
  const stop = machine.onMachineSwitch((to, from) => went.push([to, from]));
  paired = [{ id: "studio", name: "Studio", host: "studio", state: "online" }];
  for (const listener of localListeners) listener(news("machines"));
  await settle();
  expect(machine.currentMachineId()).toBe("studio");
  expect(went).toEqual([["studio", null]]);
  stop();
});

test("a call goes to the machine shown when it was made", async () => {
  const usage = transport.loopCall<string>("usage.totals");
  machine.pickMachine("this-one");
  expect(machine.currentMachineId()).toBeNull();
  expect(stored.get("loop:sidebar:computer")).toBe('"this-one"');
  expect(await transport.loopCall<string>("usage.totals")).toBe("here");
  answers[0]!();
  expect(await usage).toBe("studio");
  expect(calls).toEqual(["studio usage.totals", "here usage.totals"]);
});

test("a feature nobody listed follows the machine; this computer's own and a thread's calls don't", async () => {
  machine.pickMachine("studio");
  const answered = transport.loopCall("brandNew.thing", { sessionId: "tab-1" });
  await settle();
  answers[0]!();
  await answered;
  await transport.loopCall("keybindings.get");
  await transport.loopCall("machines.discover");
  await transport.loopCall("session.prompts");
  // The desktop app finds the thread's machine itself.
  await transport.loopCall("session.rename", { sessionId: "t1", name: "x" });
  expect(calls).toEqual([
    "studio brandNew.thing",
    "here keybindings.get",
    "here machines.discover",
    "here session.prompts",
    "here session.rename",
  ]);
});

test("news comes from the machine shown, but threads are heard wherever they run", () => {
  machine.pickMachine("studio");
  const heard: string[] = [];
  const stop = transport.onLoopEvent(({ sessionId, part }) => heard.push(`${sessionId}${(part as { type: string }).type}`));
  const here = (event: LoopEvent) => localListeners.forEach((listener) => listener(event));
  const from = (id: string, event: LoopEvent) => machineListeners.forEach((listener) => listener(id, event));
  here(news("agents"));
  here(news("keybindings"));
  here({ ...news("-status"), sessionId: "mine" });
  from("laptop", news("automation"));
  from("laptop", { ...news("-status"), sessionId: "theirs" });
  from("studio", news("brand-new"));
  from("studio", news("keybindings"));
  stop();
  expect(heard).toEqual(["keybindings", "mine-status", "theirs-status", "brand-new"]);
});

test("each machine has its own database tabs, there again on the way back", () => {
  machine.pickMachine("this-one");
  const mine = workspace.getState().openQuery("shop", "select 1");
  workspace.getState().remember("shop", "select 1");
  machine.pickMachine("studio");
  expect(workspace.getState()).toMatchObject({ tabs: [], activeTabId: null, history: {} });
  // What reading Studio's connections does: nothing of this one's may go with it.
  workspace.getState().keepConnections(["metrics"]);
  const theirs = workspace.getState().openQuery("metrics");
  expect(openTabIds().toSorted()).toEqual([mine, theirs].toSorted());
  machine.pickMachine("this-one");
  expect(workspace.getState()).toMatchObject({ activeTabId: mine, history: { shop: ["select 1"] } });
  expect(workspace.getState().tabs.map(({ id }) => id)).toEqual([mine]);
  machine.pickMachine("studio");
  expect(workspace.getState().tabs.map(({ id }) => id)).toEqual([theirs]);
});
