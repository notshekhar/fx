import { afterAll, beforeAll, expect, test } from "bun:test";

import { machineIdOf, subscribeMachines } from "./machines.ts";
import { textForMachine } from "./moveThread.ts";

/** This machine's core, with one other machine paired. */
const sent: unknown[] = [];
const answers: Record<string, (params: never) => unknown> = {
  "machines.status": () => ({ machines: [{ id: "studio", name: "studio", host: "studio", state: "online" }] }),
  "thread.filesIn": () => ["/me/a.md", "/me/a.md.bak"],
  "machines.sendFiles": ({ id, paths }: { id: string; paths: string[] }) => {
    sent.push([id, paths]);
    return { paths: paths.map((path) => path.replace("/me", "/there")) };
  },
};
const globals = globalThis as { window?: unknown };
const realWindow = globals.window;

beforeAll(async () => {
  globals.window = {
    loop: {
      call: async (method: string, params: never) => answers[method]!(params),
      onEvent: () => () => {},
      machines: { call: async () => null, onEvent: () => () => {}, onWorkspace: () => () => {} },
    },
  };
  subscribeMachines(() => {});
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(machineIdOf("studio")).toBe("studio");
});
afterAll(() => {
  globals.window = realWindow;
});

test("files a draft names are copied to the machine it goes to, and named where they landed", async () => {
  expect(await textForMachine("read /me/a.md and /me/a.md.bak", "studio")).toBe("read /there/a.md and /there/a.md.bak");
  expect(sent).toEqual([["studio", ["/me/a.md", "/me/a.md.bak"]]]);
});

test("a draft for this machine stays as it is", async () => {
  expect(await textForMachine("read /me/a.md", "primary")).toBe("read /me/a.md");
  expect(sent).toHaveLength(1);
});
