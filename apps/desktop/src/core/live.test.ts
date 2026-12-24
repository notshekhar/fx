/** Idle threads leave memory, and only what the store already has all of does. */
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openStore } from "../store/index.js";
import { LiveSessions } from "./live.js";

const KEEP_MS = 20;
const pastIdle = () => Bun.sleep(KEEP_MS * 5);

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "oren-live-"));
  dirs.push(dir);
  const store = openStore(join(dir, "oren.db"));
  store.sessions.create({ id: "t", cwd: dir, provider: "claude-code", model: "default" });
  const live = new LiveSessions(store, () => {}, { keepIdleMs: KEEP_MS });
  const setRunning = (running: boolean) => live.emit("t", { type: "session-running", data: { running } });
  /** A message, which starts a turn. */
  const say = (text: string) => live.emit("t", { type: "user-message", data: { id: text, text, ts: 1 } });
  return { live, say, setRunning };
}

test("an idle thread is dropped, and loads again as it was", async () => {
  const { live, say, setRunning } = setup();
  say("hello");
  setRunning(false);
  const before = live.get("t");
  await pastIdle();

  const after = live.get("t");
  expect(after).not.toBe(before);
  expect(after.transcript.messages).toEqual(before.transcript.messages);
  expect(after.seq).toBe(before.seq);
});

test("a thread mid-turn stays, and goes once the turn is over", async () => {
  const { live, say, setRunning } = setup();
  say("hello");
  setRunning(true);
  const running = live.get("t");
  await pastIdle();
  expect(live.get("t")).toBe(running);

  setRunning(false);
  await pastIdle();
  expect(live.get("t")).not.toBe(running);
});

test("a thread in use stays", async () => {
  const { live } = setup();
  const first = live.get("t");
  for (let i = 0; i < 10; i += 1) {
    await Bun.sleep(KEEP_MS / 4);
    expect(live.get("t")).toBe(first);
  }
});
