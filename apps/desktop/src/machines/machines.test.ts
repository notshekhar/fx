/**
 * Working on another machine, end to end: two oren cores with their own
 * databases, talking over real sockets.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { PromptResponse } from "@agentclientprotocol/sdk";
import WebSocket from "ws";

import { replyScript, update, waitFor, type Script } from "../core/testing.js";
import { SECRET_HEADER, SOCKET_PATH } from "./protocol.js";
import { FakeNetwork, pairMachines, removeMachine, stateOfOther, testMachine, until, type TestMachine } from "./testing.js";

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
const studioState = () => stateOfOther(laptop);
/** Pairs the laptop with the studio; resolves with the studio's id there. */
const pair = () => pairMachines(laptop, studio, "studio");

async function startThread(id: string): Promise<string> {
  const made = await laptop.machines.call("session.create", { provider: "claude-code", model: "claude-code/default", cwd: "/work/app" }, id);
  return (made as { sessionId: string }).sessionId;
}

/** One the person at the studio started. */
async function threadThere(): Promise<string> {
  const made = await studio.core.call("session.create", { provider: "claude-code", model: "claude-code/default" });
  return (made as { sessionId: string }).sessionId;
}

/** Copies are made in the background, one after another; a pick saved for a thread waits its turn after them. */
const copiesCaughtUp = (sessionId: string) =>
  laptop.machines.call("session.setChoices", { sessionId, model: "claude-code/default" });

const studioFinished = (turns: number) =>
  waitFor(() => studio.heard.filter(({ params }) => (params as { running?: boolean }).running === false).length >= turns);

const partType = (params: unknown) => (params as { part?: { type?: string } }).part?.type;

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

  test("one started over there is listed here, and opening it shows, streams and answers it as it is there", async () => {
    const id = await pair();
    const sessionId = await threadThere();
    await studio.core.call("session.send", { sessionId, input: "over there" });
    await studioFinished(1);
    expect((await list(id)).map((row) => row.id)).toEqual([sessionId]);
    expect(((await laptop.machines.call("session.projects", {}, id)) as { count: number }[])[0]?.count).toBe(1);

    expect(laptop.machines.follows(sessionId)).toBe(false);
    await laptop.machines.call("session.attach", { sessionId }, id);
    expect(await textOf(sessionId)).toContain("over there");
    const from = laptop.heard.length;
    await send(sessionId, "from the laptop");
    expect(laptop.heard.slice(from).some(({ method }) => method === "session.event")).toBe(true);
    // One thread, not two: the studio has what was said from here.
    expect(JSON.stringify(await studio.core.call("session.messages", { sessionId }))).toContain("from the laptop");
    expect((await list(id)).map((row) => row.id)).toEqual([sessionId]);
    expect(laptop.machines.follows(sessionId)).toBe(true);
  });

  test("one only listed says when it works and when it asks, but not every word", async () => {
    script = askingScript;
    const id = await pair();
    const sessionId = await threadThere();
    await list(id);
    await studio.core.call("session.send", { sessionId, input: "go" });
    await waitFor(() => laptop.heard.some(({ params }) => partType(params) === "prompt"));
    expect((await list(id))[0]?.running).toBe(true);
    const [prompt] = (await laptop.machines.call("session.prompts", {})) as { id: string }[];
    await laptop.machines.call("session.respond", { promptId: prompt!.id, optionId: "yes" });
    await waitFor(() => laptop.heard.some(({ params }) => (params as { running?: boolean }).running === false));
    const said = laptop.heard.filter(({ method }) => method === "session.event").map(({ params }) => partType(params));
    expect(new Set(said)).toEqual(new Set(["prompt", "prompt-settled"]));
  });

  test("offline, only what was opened here is listed; the rest says the machine is offline", async () => {
    const id = await pair();
    const opened = await threadThere();
    const unopened = await threadThere();
    await studio.core.call("session.send", { sessionId: opened, input: "read me later" });
    await studioFinished(1);
    expect(await list(id)).toHaveLength(2);
    await textOf(opened);
    await copiesCaughtUp(opened);
    studio.tailnet.stop();
    await until(async () => (await studioState()) !== "online");
    expect((await list(id)).map((row) => row.id)).toEqual([opened]);
    expect(await textOf(opened)).toContain("read me later");
    await expect(laptop.machines.call("session.messages", { sessionId: unopened })).rejects.toThrow("studio is offline");
  });

  test("a pin set on either machine is the same pin", async () => {
    const id = await pair();
    const sessionId = await threadThere();
    await list(id);
    await laptop.machines.call("session.pin", { sessionId, pinned: true });
    expect(((await studio.core.call("session.list", {})) as { pinnedAt?: number }[])[0]?.pinnedAt).toBeNumber();
    await studio.core.call("session.pin", { sessionId, pinned: false });
    expect(((await list(id)) as (Row & { pinnedAt?: number })[])[0]?.pinnedAt).toBeUndefined();
  });

  test("its approvals show here and are answered from here", async () => {
    script = askingScript;
    const id = await pair();
    const sessionId = await startThread(id);
    const sent = send(sessionId);
    await waitFor(() => laptop.heard.some(({ params }) => partType(params) === "prompt"));
    const [prompt] = (await laptop.machines.call("session.prompts", {})) as { id: string; sessionId: string }[];
    expect(prompt?.sessionId).toBe(sessionId);
    expect((await list(id))[0]?.running).toBe(true);
    await laptop.machines.call("session.respond", { promptId: prompt!.id, optionId: "yes" });
    await sent;
    expect(await textOf(sessionId)).toContain("selected");
  });

  test("its usage and settings answer for that machine, and a change lands only there", async () => {
    const id = await pair();
    await send(await startThread(id));
    const turns = async (machineId?: string) =>
      ((await laptop.machines.call("cost.stats", {}, machineId)) as { lifetimeTurns: number }).lifetimeTurns;
    expect([await turns(id), await turns()]).toEqual([1, 0]);

    await laptop.machines.call("mcp.add", { name: "there", transport: "stdio", command: "true" }, id);
    const servers = async (machine: TestMachine) => ((await machine.core.call("mcp.list", {})) as { name: string }[]).map(({ name }) => name);
    expect([await servers(studio), await servers(laptop)]).toEqual([["there"], []]);
  });

  test("pages open on it hear its news, but not about its window", async () => {
    const id = await pair();
    const heard = () => laptop.heard.filter(({ machineId }) => machineId === id).map(({ method }) => method);
    studio.core.emit("notification", { method: "keybindings.changed", params: {} });
    studio.core.emit("notification", { method: "clientSettings.apply", params: { key: "theme", value: "dark" } });
    studio.core.emit("notification", { method: "automation.changed", params: {} });
    await waitFor(() => heard().includes("automation.changed"));
    expect(heard()).not.toContain("keybindings.changed");
    expect(heard()).not.toContain("clientSettings.apply");
  });

  test("a sign-in's question names its machine, as both can have the same agent", async () => {
    const id = await pair();
    const prompt = { id: "p1", sessionId: "agent:claude" };
    studio.core.emit("notification", { method: "agents.event", params: { sessionId: "agent:claude", part: { type: "prompt", data: prompt } } });
    await waitFor(() => laptop.heard.some(({ method }) => method === "agents.event"));
    const { params } = laptop.heard.find(({ method }) => method === "agents.event")!;
    const filed = `agent:claude@${id}`;
    expect(params).toEqual({ sessionId: filed, part: { type: "prompt", data: { ...prompt, sessionId: filed } } });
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

  test("deleting it deletes it there", async () => {
    const id = await pair();
    const sessionId = await startThread(id);
    await laptop.machines.call("session.delete", { sessionId }, id);
    expect(await list(id)).toEqual([]);
    expect(await studio.core.call("session.list", {})).toEqual([]);

    const other = await startThread(id);
    studio.tailnet.stop();
    await until(async () => (await studioState()) !== "online");
    await expect(laptop.machines.call("session.delete", { sessionId: other }, id)).rejects.toThrow("studio is offline");
    expect((await list(id)).map((row) => row.id)).toEqual([other]);
  });

  test("a subthread its agent starts comes along", async () => {
    const id = await pair();
    const sessionId = await startThread(id);
    await send(sessionId);
    const messages = (await studio.core.call("session.messages", { sessionId })) as { messages: { id: string }[] };
    await studio.core.call("session.fork", { sessionId, entryId: messages.messages[0]!.id, position: "at" });
    await until(async () => (await list(id)).length === 2);
    await copiesCaughtUp(sessionId);
    studio.tailnet.stop();
    await until(async () => (await studioState()) !== "online");
    expect(await list(id)).toHaveLength(2);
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

test("quitting with another machine connected leaves the closed database alone", async () => {
  const desk = testMachine(network, "desk", replyScript);
  desk.tailnet.start();
  await desk.machines.call("machines.setSharing", { on: true });
  await pairMachines(laptop, desk, "desk");

  const uncaught: unknown[] = [];
  const note = (error: unknown) => void uncaught.push(error);
  process.on("uncaughtException", note);
  try {
    // As main.ts quits: the core closes the database without waiting for the connections.
    const stopping = desk.machines.stop();
    await desk.core.stop();
    await stopping;
    await until(async () => (await studioState()) === "offline");
  } finally {
    process.off("uncaughtException", note);
    removeMachine(desk);
  }
  expect(uncaught).toEqual([]);
});

describe("staying connected", () => {
  const found = () => laptop.machines.call("machines.discover", {}) as Promise<{ host: string; added: boolean }[]>;

  test("a machine whose name changed is found again without pairing, and stays found", async () => {
    await pair();
    studio.tailnet.stop();
    await until(async () => (await studioState()) === "offline");
    studio.tailnet.rename("studio-2");
    studio.tailnet.start();
    await until(async () => (await studioState()) === "online");
    expect((await found()).map(({ host, added }) => ({ host, added }))).toEqual([{ host: "studio-2", added: true }]);
    expect((await status(studio)).devices).toHaveLength(1);
  });

  test("another machine that took its old name isn't mistaken for it", async () => {
    const other = testMachine(network, "other", replyScript);
    try {
      await pair();
      studio.tailnet.stop();
      studio.tailnet.rename("studio-2");
      other.tailnet.start();
      other.tailnet.rename("studio");
      await other.machines.call("machines.setSharing", { on: true });
      const seen = new Set<string | undefined>();
      for (let look = 0; look < 20; look++) {
        seen.add(await studioState());
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(seen).not.toContain("refused");
      studio.tailnet.start();
      await until(async () => (await studioState()) === "online");
    } finally {
      await other.stop();
      removeMachine(other);
    }
  });

  test("stays awake only while another machine is connected, and only if wanted", async () => {
    const said: boolean[] = [];
    studio.machines.on("stayAwake", (on) => said.push(on));
    await pair();
    await waitFor(() => said.at(-1) === true);
    await studio.machines.call("machines.setStayAwake", { on: false });
    expect(said.at(-1)).toBe(false);
    await studio.machines.call("machines.setStayAwake", { on: true });
    expect(said.at(-1)).toBe(true);
    laptop.tailnet.stop();
    await waitFor(() => said.at(-1) === false);
  });

  test("reconnecting while this machine isn't on Tailscale says so", async () => {
    const id = await pair();
    laptop.tailnet.stop();
    await expect(laptop.machines.call("machines.reconnect", { id })).rejects.toThrow("isn't on Tailscale");
  });
});
