import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import { mcpSocketPath, removeDeadSockets } from "./sockets.js";

const home = mkdtempSync(join(tmpdir(), "oren-sockets-"));
afterEach(() => rmSync(home, { recursive: true, force: true }));

test("removes the sockets of processes that are gone, and nothing else", () => {
  // No folder yet: a first start.
  removeDeadSockets(home);

  const exited = Bun.spawnSync(["true"]).pid;
  const mine = mcpSocketPath(home);
  mkdirSync(dirname(mine), { recursive: true });
  for (const path of [mine, mcpSocketPath(home, exited), join(dirname(mine), "other.sock")]) writeFileSync(path, "");

  removeDeadSockets(home);
  expect(readdirSync(dirname(mine)).sort()).toEqual([basename(mine), "other.sock"].sort());
});
