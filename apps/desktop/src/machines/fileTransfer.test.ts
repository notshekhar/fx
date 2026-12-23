/** Files dropped into a thread on another machine, over a real socket between two orens. */
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { replyScript } from "../core/testing.js";
import { ReceivedFiles, sendFiles } from "./fileTransfer.js";
import { FakeNetwork, pairMachines, removeMachine, stateOfOther, testMachine, until, type TestMachine } from "./testing.js";

let laptop: TestMachine;
let studio: TestMachine;
let studioId: string;
let desk: string;

beforeEach(async () => {
  const network = new FakeNetwork();
  studio = testMachine(network, "studio", replyScript);
  laptop = testMachine(network, "laptop", replyScript);
  studio.tailnet.start();
  laptop.tailnet.start();
  await studio.machines.call("machines.setSharing", { on: true });
  studioId = await pairMachines(laptop, studio, "studio");
  desk = mkdtempSync(join(tmpdir(), "oren-desk-"));
});

afterEach(async () => {
  await laptop.stop();
  await studio.stop();
  removeMachine(laptop);
  removeMachine(studio);
  rmSync(desk, { recursive: true, force: true });
});

async function drop(...paths: string[]): Promise<string[]> {
  const { paths: there } = (await laptop.machines.call("machines.sendFiles", { id: studioId, paths })) as { paths: string[] };
  return there;
}

function onDesk(name: string, content: string | Uint8Array): string {
  const path = join(desk, name);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
  return path;
}

test("files arrive whole, whatever their size, and two of one name stay two", async () => {
  // Over two chunks, and not a multiple of one.
  const big = new Uint8Array(9 * 1024 * 1024 + 7).map((_, index) => index % 251);
  const there = await drop(onDesk("report v2.pdf", big), onDesk("empty.txt", ""), onDesk("a/notes.md", "from a"), onDesk("b/notes.md", "from b"));
  expect(there.every((path) => path.startsWith(join(studio.dir, "received")))).toBe(true);
  expect(readFileSync(there[0]!).equals(big)).toBe(true);
  expect(there.slice(1).map((path) => readFileSync(path, "utf8"))).toEqual(["", "from a", "from b"]);
  expect(there[0]).toEndWith("/report v2.pdf");
});

test("a folder arrives as a folder, without the links in it", async () => {
  onDesk("site/index.html", "<p>");
  onDesk("site/img/logo.svg", "<svg>");
  symlinkSync(desk, join(desk, "site", "loop"));
  const [folder] = await drop(join(desk, "site"));
  expect(folder).toEndWith("/site");
  expect(readFileSync(join(folder!, "img", "logo.svg"), "utf8")).toBe("<svg>");
  expect(() => readFileSync(join(folder!, "loop", "site", "index.html"))).toThrow();
});

test("says so when the other machine is offline or too old", async () => {
  const path = onDesk("notes.md", "hi");
  const tooOld = () => Promise.reject(new Error("Method not found: machine.receiveFile"));
  await expect(sendFiles([path], "studio", tooOld)).rejects.toThrow("Update oren on studio");
  studio.tailnet.stop();
  await until(async () => (await stateOfOther(laptop)) !== "online");
  await expect(drop(path)).rejects.toThrow("studio is offline");
});

test("a name can't climb out of the folder", async () => {
  const received = new ReceivedFiles(join(desk, "received"));
  for (const [transfer, name] of [["t", "../../x"], ["..", "x"], ["t", "/etc/x"], ["t", ""]] as const) {
    await expect(received.write({ transfer, name, first: true, data: "" })).rejects.toThrow("isn't a file name");
  }
});
