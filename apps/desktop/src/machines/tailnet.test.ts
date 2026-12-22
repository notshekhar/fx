/** oren's Tailscale process from outside: a real program over stdio, scripted. */
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { waitFor } from "../core/testing.js";
import { SECRET_HEADER } from "./protocol.js";
import { TailnetProcess } from "./tailnet.js";

let dir: string;
let tailnet: TailnetProcess;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "oren-tailnet-"));
  tailnet = new TailnetProcess({ program: join(dir, "helper"), dir, hostname: "oren-test", restartMs: 20 });
});
afterEach(() => {
  tailnet.stop();
  rmSync(dir, { recursive: true, force: true });
});

/** The helper is a shell script: these lines, run in place of native/tailnet. */
const helper = (...lines: string[]) => writeFileSync(join(dir, "helper"), ["#!/bin/sh", ...lines].join("\n"), { mode: 0o755 });
const RUNNING = `echo '{"type":"state","state":{"state":"running","name":"oren-test","proxy":"127.0.0.1:1234"}}'`;

test("it answers questions and says how to reach a machine, and keeps the proxy to itself", async () => {
  helper(RUNNING, "read line", `echo '{"id":1,"result":[{"name":"studio","host":"studio","os":"macOS","online":true}]}'`, "read end");
  tailnet.start();
  await waitFor(() => tailnet.state.state === "running");
  expect(tailnet.state).toEqual({ state: "running", name: "oren-test" });
  expect(await tailnet.peers()).toMatchObject([{ host: "studio" }]);
  expect(tailnet.route("studio")).toEqual({ baseUrl: "http://127.0.0.1:1234/peer/studio", headers: { [SECRET_HEADER]: tailnet.secret } });
});

test("it starts again when it dies while running", async () => {
  helper(RUNNING, 'if [ ! -f "$0.died" ]; then touch "$0.died"; sleep 0.1; exit 1; fi', "read end");
  const states: string[] = [];
  tailnet.on("state", ({ state }) => states.push(state));
  tailnet.start();
  await waitFor(() => states.length === 5);
  expect(states).toEqual(["starting", "running", "failed", "starting", "running"]);
});

test("after it fails it can be turned off, and on again", async () => {
  helper("exit 1");
  tailnet.start();
  await waitFor(() => tailnet.state.state === "failed");
  await expect(tailnet.peers()).rejects.toThrow("Tailscale is off");

  tailnet.stop();
  expect(tailnet.state).toEqual({ state: "off" });
  helper(RUNNING, "read end");
  tailnet.start();
  await waitFor(() => tailnet.state.state === "running");
});
