/**
 * Working on another machine, end to end: two oren cores with their own
 * databases, talking over real sockets.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { PromptResponse } from "@agentclientprotocol/sdk";
import WebSocket from "ws";

import { replyScript, update, waitFor, type Script } from "../core/testing.js";
import { SECRET_HEADER, SOCKET_PATH } from "./protocol.js";
import { FakeNetwork, removeMachine, testMachine, type TestMachine } from "./testing.js";

interface Status {
  readonly sharing: boolean;
  readonly devices: readonly { id: string; name: string; connected: boolean }[];
  readonly machines: readonly { id: string; name: string; state: string }[];
}
interface Row {
  readonly id: string;
  readonly name?: string;
  readonly running: boolean;
}

/** Asks before it answers, so a turn waits for the person. */
const askingScript: Script = async (events, acp) => {
  const answer = await events.requestPermission({
    sessionId: acp,
    toolCall: { toolCallId: "t1", title: "Run ls" },
    options: [{ optionId: "yes", name: "Yes", kind: "allow_once" }],
  }, new AbortController().signal);
  update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: JSON.stringify(answer.outcome) } });
  return { stopReason: "end_turn" } as PromptResponse;
};

let network: FakeNetwork;
let laptop: TestMachine;
let studio: TestMachine;
let script: Script;

beforeEach(async () => {
  network = new FakeNetwork();
  script = replyScript;
  studio = testMachine(network, "studio", (...args) => script(...args));
  laptop = testMachine(network, "laptop", (...args) => script(...args));
  studio.tailnet.start();
  laptop.tailnet.start();
  await studio.machines.call("machines.setSharing", { on: true });
});

afterEach(async () => {
  await laptop.stop();
  await studio.stop();
  removeMachine(laptop);
  removeMachine(studio);
});

const status = async (machine: TestMachine) => (await machine.machines.call("machines.status", {})) as Status;
const studioState = async () => (await status(laptop)).machines[0]?.state;

async function until(check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 3_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("until: timed out");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** Pairs the laptop with the studio; resolves with the studio's id there. */
async function pair(): Promise<string> {
  const { code } = (await studio.machines.call("machines.pairingCode", {})) as { code: string };
  const { machines } = (await laptop.machines.call("machines.add", { host: "studio", code })) as Status;
  await until(async () => (await studioState()) === "online");
  return machines[0]!.id;
}

async function startThread(id: string): Promise<string> {
  const made = await laptop.machines.call("session.create", { provider: "claude-code", model: "claude-code/default", cwd: "/work/app" }, id);
  return (made as { sessionId: string }).sessionId;
}

const list = async (id: string) => (await laptop.machines.call("session.list", {}, id)) as Row[];
const textOf = async (sessionId: string) => JSON.stringify(((await laptop.machines.call("session.messages", { sessionId })) as { messages: unknown }).messages);

/** Sends to a thread and waits for the reply to have ended here. */
async function send(sessionId: string, text = "hello"): Promise<void> {
  const from = laptop.heard.length;
  await laptop.machines.call("session.send", { sessionId, input: text });
  await waitFor(() =>
    laptop.heard.slice(from).some(({ method, params }) => {
      const change = params as { sessionId?: string; change?: string; running?: boolean };
      return method === "session.status" && change.sessionId === sessionId && change.running === false;
    }),
  );
}

describe("pairing", () => {
  test("a machine is found, added with its code, and shows on both ends", async () => {
    expect(await laptop.machines.call("machines.discover", {})).toMatchObject([{ host: "studio", added: false, machine: { name: "studio" } }]);
    await pair();
    expect(await laptop.machines.call("machines.discover", {})).toMatchObject([{ host: "studio", added: true }]);
    expect((await status(studio)).devices).toMatchObject([{ name: "laptop", connected: true }]);
  });

  test("a wrong code is refused, five of them cancel it, and a code works once", async () => {
    const { code } = (await studio.machines.call("machines.pairingCode", {})) as { code: string };
    const wrong = code === "000000" ? "000001" : "000000";
    for (let guess = 0; guess < 5; guess++) {
      await expect(laptop.machines.call("machines.add", { host: "studio", code: wrong })).rejects.toThrow("wrong or has expired");
    }
    await expect(laptop.machines.call("machines.add", { host: "studio", code })).rejects.toThrow("wrong or has expired");

    const next = (await studio.machines.call("machines.pairingCode", {})) as { code: string };
    await laptop.machines.call("machines.add", { host: "studio", code: ` ${next.code.slice(0, 3)} ${next.code.slice(3)}` });
    await expect(laptop.machines.call("machines.add", { host: "studio", code: next.code })).rejects.toThrow("wrong or has expired");
  });

  test("nobody gets in without oren's Tailscale process, a token, or from a web page", async () => {
    const { port, secret } = network.shared.get("studio")!;
    const base = `127.0.0.1:${port}`;
    expect((await fetch(`http://${base}/oren/machine`)).status).toBe(403);
    expect((await fetch(`http://${base}/oren/machine`, { headers: { [SECRET_HEADER]: secret, origin: "https://evil.example" } })).status).toBe(403);
    const opens = (headers: Record<string, string>) =>
      new Promise<boolean>((resolve) => {
        const socket = new WebSocket(`ws://${base}${SOCKET_PATH}`, { headers });
        socket.on("open", () => (socket.terminate(), resolve(true)));
        socket.on("error", () => resolve(false));
      });
    expect(await opens({ [SECRET_HEADER]: secret })).toBe(false);
    expect(await opens({ [SECRET_HEADER]: secret, authorization: "Bearer guess" })).toBe(false);
  });

  test("a removed device is cut off and stays out", async () => {
    await pair();
    const [device] = (await status(studio)).devices;
    await studio.machines.call("machines.removeDevice", { id: device!.id });
    await until(async () => (await studioState()) === "refused");
    expect((await status(studio)).devices).toEqual([]);
  });

  test("turning sharing off cuts everyone off; on again lets them back", async () => {
    await pair();
    await studio.machines.call("machines.setSharing", { on: false });
    await until(async () => (await studioState()) !== "online");
    await studio.machines.call("machines.setSharing", { on: true });
    await until(async () => (await studioState()) === "online");
  });
});

describe("a thread on the other machine", () => {
  test("runs there, streams here, and is saved on both", async () => {
    const id = await pair();
    const sessionId = await startThread(id);
    await send(sessionId);

    expect(studio.agents).toHaveLength(1);
    expect(laptop.agents).toHaveLength(0);
    expect(laptop.heard.some(({ method, machineId }) => method === "session.event" && machineId === id)).toBe(true);
    expect(await textOf(sessionId)).toContain("Hi there.");
    expect((await list(id)).map((row) => row.id)).toEqual([sessionId]);
    // Not in this machine's own list, nor in its spending.
    expect(await laptop.machines.call("session.list", {})).toEqual([]);
    expect(await laptop.core.call("usage.totals", {})).toEqual(await testTotals());
    expect(((await studio.core.call("session.list", {})) as Row[]).map((row) => row.id)).toEqual([sessionId]);
  });

  /** What an oren that never ran a turn reports. */
  async function testTotals(): Promise<unknown> {
    const fresh = testMachine(new FakeNetwork(), "fresh", replyScript);
    const totals = await fresh.core.call("usage.totals", {});
    await fresh.stop();
    removeMachine(fresh);
    return totals;
  }

  test("threads started over there don't show here until one is imported, as a fresh copy", async () => {
    const id = await pair();
    const { sessionId: original } = (await studio.core.call("session.create", { provider: "claude-code", model: "claude-code/default" })) as { sessionId: string };
    await studio.core.call("session.send", { sessionId: original, input: "over there" });
    await waitFor(() => JSON.stringify(studio.heard).includes('"running":false'));
    expect(await list(id)).toEqual([]);
    expect(((await laptop.machines.call("machines.threads", { id })) as Row[]).map((row) => row.id)).toEqual([original]);

    const { sessionId: copy } = (await laptop.machines.call("machines.importThread", { id, sessionId: original })) as { sessionId: string };
    expect(copy).not.toBe(original);
    expect((await list(id)).map((row) => row.id)).toEqual([copy]);
    expect(await textOf(copy)).toContain("over there");
    const before = JSON.stringify(await studio.core.call("session.messages", { sessionId: original }));
    await send(copy, "carry on");
    expect(JSON.stringify(await studio.core.call("session.messages", { sessionId: original }))).toBe(before);
    // The copy's agent never saw the original, so it is told the conversation.
    expect(JSON.stringify(studio.agents[0]!.lastPrompt)).toContain("over there");
  });

  test("a thread imported into a new worktree gets files of its own; without a repository there is no copy", async () => {
    const id = await pair();
    const repo = join(studio.dir, "app");
    mkdirSync(repo);
    const git = (...args: string[]) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...args]);
    git("init", "-q", "-b", "main");
    git("commit", "-q", "--allow-empty", "-m", "first");
    const original = async (cwd: string) =>
      ((await studio.core.call("session.create", { provider: "claude-code", model: "claude-code/default", cwd })) as { sessionId: string }).sessionId;
    const importInWorktree = (sessionId: string) =>
      laptop.machines.call("machines.importThread", { id, sessionId, worktree: true }) as Promise<{ sessionId: string }>;

    const { sessionId: copy } = await importInWorktree(await original(repo));
    const [row] = (await list(id)) as (Row & { cwd: string; worktreePath?: string })[];
    expect(row).toMatchObject({ id: copy, cwd: repo });
    expect(row!.worktreePath).not.toBe(repo);
    expect(existsSync(row!.worktreePath!)).toBe(true);

    const plain = join(studio.dir, "plain");
    mkdirSync(plain);
    await expect(importInWorktree(await original(plain))).rejects.toThrow();
    expect(await list(id)).toHaveLength(1);
  });

  test("its approvals show here and are answered from here", async () => {
    script = askingScript;
    const id = await pair();
    const sessionId = await startThread(id);
    const sent = send(sessionId);
    await waitFor(() => laptop.heard.some(({ params }) => (params as { part?: { type?: string } }).part?.type === "prompt"));
    const [prompt] = (await laptop.machines.call("session.prompts", {})) as { id: string; sessionId: string }[];
    expect(prompt?.sessionId).toBe(sessionId);
    expect((await list(id))[0]?.running).toBe(true);
    await laptop.machines.call("session.respond", { promptId: prompt!.id, optionId: "yes" });
    await sent;
    expect(await textOf(sessionId)).toContain("selected");
  });

  test("offline it can be read but not sent to, and catches up when the machine is back", async () => {
    const id = await pair();
    const sessionId = await startThread(id);
    await send(sessionId);
    const agents = await laptop.machines.call("catalog.list", {}, id);
    studio.tailnet.stop();
    await until(async () => (await studioState()) !== "online");

    expect((await list(id)).map((row) => row.id)).toEqual([sessionId]);
    expect(await textOf(sessionId)).toContain("Hi there.");
    expect(await laptop.machines.call("catalog.list", {}, id)).toEqual(agents);
    await expect(laptop.machines.call("session.send", { sessionId, input: "?" })).rejects.toThrow("studio is offline");

    // Meanwhile, over there: another message, a rename, and a thread deleted.
    await studio.core.call("session.send", { sessionId, input: "typed on the studio" });
    await waitFor(() => studio.heard.filter(({ params }) => (params as { running?: boolean }).running === false).length === 2);
    await studio.core.call("session.rename", { sessionId, name: "Renamed there" });
    studio.tailnet.start();
    await until(async () => (await studioState()) === "online");
    expect((await list(id))[0]?.name).toBe("Renamed there");

    studio.tailnet.stop();
    await until(async () => (await studioState()) !== "online");
    expect(await textOf(sessionId)).toContain("typed on the studio");
    await studio.core.call("session.delete", { sessionId });
    studio.tailnet.start();
    await until(async () => (await studioState()) === "online");
    expect(await list(id)).toEqual([]);
  });

  test("the copies outlive a restart with the other machine off", async () => {
    const id = await pair();
    const sessionId = await startThread(id);
    await send(sessionId);
    await laptop.stop();
    studio.tailnet.stop();
    laptop = testMachine(network, "laptop", replyScript, laptop.dir);
    laptop.tailnet.start();
    expect((await list(id)).map((row) => row.id)).toEqual([sessionId]);
    expect(await textOf(sessionId)).toContain("Hi there.");
  });

  test("deleting drops the copy here; deleting there too is a call of its own", async () => {
    const id = await pair();
    const kept = await startThread(id);
    await laptop.machines.call("session.delete", { sessionId: kept }, id);
    expect(await list(id)).toEqual([]);
    expect(((await studio.core.call("session.list", {})) as Row[]).map((row) => row.id)).toEqual([kept]);

    const removed = await startThread(id);
    await laptop.machines.call("machines.deleteThread", { sessionId: removed });
    expect(await list(id)).toEqual([]);
    expect(((await studio.core.call("session.list", {})) as Row[]).map((row) => row.id)).toEqual([kept]);
  });

  test("a subthread its agent starts comes along", async () => {
    const id = await pair();
    const sessionId = await startThread(id);
    await send(sessionId);
    const messages = (await studio.core.call("session.messages", { sessionId })) as { messages: { id: string }[] };
    await studio.core.call("session.fork", { sessionId, entryId: messages.messages[0]!.id, position: "at" });
    await until(async () => (await list(id)).length === 2);
  });
});

describe("the other machine's workspace", () => {
  test("answers files and git, carries bytes, and refuses anything else", async () => {
    const id = await pair();
    studio.host.answer = { ok: true, data: new Uint8Array([1, 2, 255]), mimeType: "image/png" };
    expect(await laptop.machines.call("workspace.fs.readAsset", { absolutePath: "/a.png" }, id)).toEqual({
      ok: true,
      data: { $bytes: "AQL/" },
      mimeType: "image/png",
    });
    expect(await laptop.machines.readImage(id, "/a.png")).toEqual(Buffer.from([1, 2, 255]));
    expect(laptop.host.calls).toEqual([]);
    await expect(laptop.machines.call("workspace.nope", {}, id)).rejects.toThrow("Method not found");
  });

  test("a terminal's output goes only to the machine that opened it", async () => {
    const id = await pair();
    const heard: unknown[] = [];
    laptop.machines.on("workspace", (event) => heard.push(event));
    expect(studio.host.remoteTerminals).toBe(true);
    await laptop.machines.call("workspace.pty.open", { threadId: "mine", terminalId: "1" }, id);
    const say = (threadId: string) => studio.host.emit("notify", { channel: "oren:remoteTerminal", payload: { threadId, data: threadId } });
    say("somebody-elses");
    say("mine");
    await waitFor(() => heard.length > 0);
    expect(heard).toEqual([{ machineId: id, channel: "loop:terminal", payload: { threadId: "mine", data: "mine" } }]);

    // After a drop the shell is still there, so its pane reads it again rather than opening it.
    studio.tailnet.stop();
    await until(async () => (await studioState()) !== "online");
    studio.tailnet.start();
    await until(async () => (await studioState()) === "online");
    await laptop.machines.call("workspace.pty.snapshot", { threadId: "mine", terminalId: "1" }, id);
    say("mine");
    await waitFor(() => heard.length === 2);
  });
});
