/** Moving a thread between two real oren cores, over real sockets. */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { replyScript, update, type Script } from "../core/testing.js";
import { FakeNetwork, pairMachines, removeMachine, testMachine, until, type TestMachine } from "./testing.js";
import type { MovedThread } from "./moveThread.js";

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

let network: FakeNetwork;
let laptop: TestMachine;
let studio: TestMachine;
let studioId: string;
let script: Script;
/** What each agent was sent, on whichever machine. */
let prompts: string[];

beforeEach(async () => {
  network = new FakeNetwork();
  script = replyScript;
  prompts = [];
  const scripted: Script = (events, acp, prompt, ...rest) => {
    prompts.push(String(prompt));
    return script(events, acp, prompt, ...rest);
  };
  studio = testMachine(network, "studio", scripted);
  laptop = testMachine(network, "laptop", scripted);
  studio.tailnet.start();
  laptop.tailnet.start();
  await studio.machines.call("machines.setSharing", { on: true });
  studioId = await pairMachines(laptop, studio, "studio");
});

afterEach(async () => {
  await laptop.stop();
  await studio.stop();
  removeMachine(laptop);
  removeMachine(studio);
});

const call = <T>(method: string, params: unknown, machineId?: string) => laptop.machines.call(method, params, machineId) as Promise<T>;
const listed = (machineId?: string) => call<{ id: string; cwd: string; parentId?: string; pinnedAt?: number }[]>("session.list", {}, machineId);
const messagesOf = async (sessionId: string, machineId?: string) =>
  JSON.stringify((await call<{ messages: unknown }>("session.messages", { sessionId }, machineId)).messages);

async function start(cwd: string, input: string, machineId?: string, extra: object = {}): Promise<string> {
  const { sessionId } = await call<{ sessionId: string }>("session.create", { provider: "claude-code", model: "claude-code/default", cwd }, machineId);
  await send(sessionId, input, extra);
  return sessionId;
}

async function send(sessionId: string, input: string, extra: object = {}): Promise<void> {
  await call("session.send", { sessionId, input, ...extra });
  await until(async () => !(await call<{ running: boolean }>("session.get", { sessionId })).running);
}

const move = (sessionId: string, cwd: string, ends: { from?: string; to?: string }) =>
  call<MovedThread>("machines.moveThread", { sessionId, cwd, ...ends });

describe("moving a thread", () => {
  test("it goes to the other machine whole, and leaves this one", async () => {
    const id = await start("/work/app", "look at /work/app/main.ts, not /work/app-2/main.ts");
    await call("session.pin", { sessionId: id });

    const { sessionId, stillThere } = await move(id, "/there/app", { to: studioId });

    expect(stillThere).toBe(false);
    expect(await listed()).toEqual([]);
    expect(await listed(studioId)).toMatchObject([{ id: sessionId, cwd: "/there/app", pinnedAt: expect.any(Number) }]);
    expect(await messagesOf(sessionId)).toContain("look at /there/app/main.ts, not /work/app-2/main.ts");
  });

  test("its agent there is told the conversation, and it goes on", async () => {
    const id = await start("/work/app", "the password is swordfish");
    const { sessionId } = await move(id, "/there/app", { to: studioId });
    await send(sessionId, "what is the password?");
    expect(prompts.at(-1)).toContain("the password is swordfish");
    expect(studio.agents).toHaveLength(1);
  });

  test("pictures and dropped files come along, and the chat points at them there", async () => {
    const notes = join(laptop.dir, "my notes.md");
    writeFileSync(notes, "remember the milk");
    const id = await start("/work/app", `read "${notes}" please`, undefined, {
      images: [{ data: PIXEL.toString("base64"), mediaType: "image/png" }],
    });

    const { sessionId } = await move(id, "/there/app", { to: studioId });

    const folder = join(studio.dir, "attachments", sessionId);
    const text = await messagesOf(sessionId);
    expect(text).not.toContain(laptop.dir);
    const [, notesThere] = /read \\"(.+?)\\" please/.exec(text)!;
    expect(notesThere).toStartWith(folder);
    expect(readFileSync(notesThere!, "utf8")).toBe("remember the milk");
    const [pictureThere] = new RegExp(`${folder}/[^"]+\\.png`).exec(text)!;
    expect(readFileSync(pictureThere)).toEqual(PIXEL);
    // The person's own file stays; oren's copy of the picture went with the thread.
    expect(existsSync(notes)).toBe(true);
    expect(existsSync(join(laptop.dir, "attachments", id))).toBe(false);
  });

  test("a folder dropped into a thread there comes back with it; one only named stays", async () => {
    const assets = join(laptop.dir, "assets");
    mkdirSync(join(assets, "icons"), { recursive: true });
    writeFileSync(join(assets, "icons/a.svg"), "<svg/>");
    const { paths } = await call<{ paths: string[] }>("machines.sendFiles", { id: studioId, paths: [assets] });
    const id = await start("/there/app", `use ${paths[0]} and ${studio.dir}`, studioId);

    const { sessionId, leftBehind } = await move(id, "/work/app", { from: studioId });

    const [, folder] = /use (\S+) and/.exec(await messagesOf(sessionId))!;
    expect(folder).toStartWith(join(laptop.dir, "attachments", sessionId));
    expect(readFileSync(join(folder!, "icons/a.svg"), "utf8")).toBe("<svg/>");
    expect(leftBehind).toEqual([studio.dir]);
  });

  test("hidden files and the project's own are not copied", async () => {
    const project = join(laptop.dir, "app");
    mkdirSync(join(laptop.dir, ".ssh"), { recursive: true });
    mkdirSync(project);
    writeFileSync(join(laptop.dir, ".ssh/id"), "secret");
    writeFileSync(join(project, "main.ts"), "code");
    const id = await start(project, `never read ${laptop.dir}/.ssh/id. Read ${project}/main.ts.`);
    const { sessionId } = await move(id, "/there/app", { to: studioId });
    expect(existsSync(join(studio.dir, "attachments", sessionId))).toBe(false);
  });

  test("only the files a message names are found in it", async () => {
    const notes = join(laptop.dir, "notes.md");
    writeFileSync(notes, "x");
    expect(await call("thread.filesIn", { text: `see ${notes}, /usr and /goal` })).toEqual([notes]);
  });

  test("a thread there comes here, with its branches", async () => {
    const id = await start("/there/app", "hello", studioId);
    const [first] = JSON.parse(await messagesOf(id)) as { id: string }[];
    await call("session.fork", { sessionId: id, entryId: first!.id, position: "at" });

    const { sessionId } = await move(id, "/work/app", { from: studioId });

    expect(await listed(studioId)).toEqual([]);
    const here = await listed();
    expect(here).toHaveLength(2);
    expect(here.find((row) => row.id !== sessionId)).toMatchObject({ parentId: sessionId, cwd: "/work/app" });
    await send(sessionId, "still there?");
    expect(await messagesOf(sessionId)).toContain("still there?");
  });

  test("a working thread, or one the other machine can't take, stays where it is", async () => {
    let finish = (): void => {};
    script = (_events, acp) =>
      new Promise((resolve) => {
        finish = () => resolve({ stopReason: "end_turn" });
        update(acp, _events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "…" } });
      });
    const { sessionId } = await call<{ sessionId: string }>("session.create", { provider: "claude-code", model: "claude-code/default", cwd: "/work/app" });
    await call("session.send", { sessionId, input: "work" });
    await until(async () => prompts.length > 0);
    await expect(move(sessionId, "/there/app", { to: studioId })).rejects.toThrow("still working");
    finish();
    await until(async () => !(await call<{ running: boolean }>("session.get", { sessionId })).running);

    studio.tailnet.stop();
    await until(async () => (await call<{ machines: { state: string }[] }>("machines.status", {})).machines[0]!.state !== "online");
    await expect(move(sessionId, "/there/app", { to: studioId })).rejects.toThrow("offline");
    expect(await listed()).toMatchObject([{ id: sessionId }]);
  });
});
