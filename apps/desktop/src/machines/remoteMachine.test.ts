/** Catching up with a machine whose answers are scripted. */
import { afterEach, beforeEach, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { waitFor } from "../core/testing.js";
import type { ThreadCopy } from "../store/threadCopy.js";
import type { LinkState, MachineLink } from "./link.js";
import { MACHINE_METHODS } from "./protocol.js";
import { RemoteMachine } from "./remoteMachine.js";
import { ThreadCopies } from "./threadCopies.js";

class FakeLink extends EventEmitter {
  state: LinkState = "offline";
  readonly asked: string[] = [];
  answer: (method: string) => unknown = () => null;
  async call(method: string): Promise<unknown> {
    this.asked.push(method);
    return this.answer(method);
  }
  start(): void {
    this.state = "online";
    this.emit("state", this.state);
  }
  stop(): void {}
}

let dir: string;
let link: FakeLink;
let machine: RemoteMachine;
let logged: string[];
let copies: ThreadCopies;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "oren-remote-"));
  link = new FakeLink();
  logged = [];
  const log = (line: string) => logged.push(line);
  copies = new ThreadCopies({ path: join(dir, "m.db"), log });
  machine = new RemoteMachine(
    { id: "m", name: "studio", host: "studio", token: "t" },
    link as unknown as MachineLink,
    copies,
    log,
  );
});
afterEach(async () => {
  await machine.close();
  rmSync(dir, { recursive: true, force: true });
});

test("it follows its threads before asking what changed, so nothing in between is missed", async () => {
  link.answer = (method) => (method === MACHINE_METHODS.sync ? { changed: [], gone: [], running: [] } : true);
  machine.start();
  await waitFor(() => machine.state === "online");
  expect(link.asked).toEqual([MACHINE_METHODS.follow, MACHINE_METHODS.sync]);
});

test("a machine that can't say what changed can still be worked on", async () => {
  link.answer = (method) => {
    if (method === MACHINE_METHODS.sync) throw new Error("database is locked");
    return true;
  };
  machine.start();
  await waitFor(() => machine.state === "online");
  expect(logged).toEqual(["[studio] database is locked"]);
});

test("a copy deleted while its news is on the way doesn't come back", async () => {
  const thread: ThreadCopy = {
    session: { id: "s", cwd: "/w", provider: "p", model: "m", created_at: 1, updated_at: 1 },
    messages: [],
    messageCount: 0,
    whole: true,
  };
  copies.write(thread);
  const news = Promise.withResolvers<ThreadCopy>();
  link.answer = (method) => {
    if (method === MACHINE_METHODS.sync) return { changed: ["s"], gone: [], running: [] };
    return method === MACHINE_METHODS.thread ? news.promise : true;
  };
  machine.start();
  await waitFor(() => link.asked.includes(MACHINE_METHODS.thread));
  await machine.call("session.delete", { sessionId: "s" });
  news.resolve(thread);
  await waitFor(() => machine.state === "online");
  expect(machine.has("s")).toBe(false);
});
