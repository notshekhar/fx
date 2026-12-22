import { expect, test } from "bun:test";

import type { MachineThread } from "../../loop/machines";
import { threadGroups } from "./connectedThreads.logic";

const thread = (id: string, cwd: string, mtime: number, more: Partial<MachineThread> = {}): MachineThread => ({
  id,
  cwd,
  mtime,
  running: false,
  name: id,
  ...more,
});
const ids = (groups: ReturnType<typeof threadGroups>) => groups.map(({ cwd, threads }) => [cwd, threads.map(({ id }) => id)]);

test("a machine's threads are grouped by folder, newest first, without their children", () => {
  const groups = threadGroups(
    [thread("old", "/a", 1), thread("new", "/b", 9), thread("mid", "/a", 5), thread("child", "/a", 8, { parentId: "mid" }), thread("side", "/a", 8, { btw: { parentId: "mid" } })],
    "",
  );
  expect(ids(groups)).toEqual([
    ["/b", ["new"]],
    ["/a", ["mid", "old"]],
  ]);
});

test("the filter reads titles and folders", () => {
  const threads = [thread("1", "/work/app", 1, { name: "Fix login" }), thread("2", "/work/site", 2, { name: "Hero" })];
  expect(ids(threadGroups(threads, "LOGIN"))).toEqual([["/work/app", ["1"]]]);
  expect(ids(threadGroups(threads, "site"))).toEqual([["/work/site", ["2"]]]);
});
