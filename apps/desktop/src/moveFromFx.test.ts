import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { FxStillOpenError, moveHome, moveProfile } from "./moveFromFx.js";
import { openDatabase } from "./store/db.js";

let root: string;
let from: string;
let to: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "oren-move-"));
  from = join(root, ".fx");
  to = join(root, ".oren");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const bodyIn = (home: string) => JSON.stringify({ parts: [{ type: "tool-fx__thread_start", toolName: "fx__thread_start", output: `${home}/attachments/s/a.png` }] });

/** A home as fx leaves it: one thread in one of its worktrees, one image. */
function fxHome(database = join(from, "fx.db")): void {
  mkdirSync(join(from, "attachments", "s"), { recursive: true });
  writeFileSync(join(from, "attachments", "s", "a.png"), "image");
  const db = openDatabase(database);
  db.prepare("INSERT INTO sessions (id, cwd, provider, model, created_at, updated_at) VALUES ('s', ?, 'a', 'm', 1, 1)").run(`${from}/worktrees/repo/one`);
  db.prepare("INSERT INTO messages VALUES ('s', 'm1', 0, 'assistant', 1, ?, 1, 1)").run(bodyIn(from));
  db.close();
}

function read(database: string): { cwd: string; body: string } {
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    return db.prepare("SELECT s.cwd, m.body FROM sessions s JOIN messages m ON m.session_id = s.id").get() as { cwd: string; body: string };
  } finally {
    db.close();
  }
}

const move = (open = false) => moveHome({ from, to, isOpen: () => open });
const renamed = () => ({ cwd: `${to}/worktrees/repo/one`, body: bodyIn(from).replaceAll("fx__", "oren__").replaceAll(from, to) });

describe("moveHome", () => {
  test("the folder, its paths and its tool names become oren's", () => {
    fxHome();
    move();
    expect(existsSync(from)).toBe(false);
    expect(existsSync(join(to, "fx.db"))).toBe(false);
    expect({ ...read(join(to, "oren.db")) }).toEqual(renamed());
    expect(readFileSync(join(to, "attachments", "s", "a.png"), "utf8")).toBe("image");
  });

  test("the copies of other machines' threads are renamed too", () => {
    fxHome();
    mkdirSync(join(from, "machines"));
    fxHome(join(from, "machines", "mac.db"));
    move();
    expect({ ...read(join(to, "machines", "mac.db")) }).toEqual(renamed());
  });

  test("a running fx keeps its folder", () => {
    fxHome();
    expect(() => move(true)).toThrow(FxStillOpenError);
    expect(existsSync(join(from, "fx.db"))).toBe(true);
    expect(existsSync(to)).toBe(false);
  });

  test("a database another process holds open is noticed", () => {
    fxHome();
    const holder = Bun.spawn(["tail", "-f", join(from, "fx.db")], { stdout: "ignore" });
    try {
      expect(() => moveHome({ from, to })).toThrow(FxStillOpenError);
    } finally {
      holder.kill();
    }
  });

  test("a move cut short after the folder was renamed is finished", () => {
    fxHome();
    const moved = { from: join(root, "gone"), to: from };
    moveHome({ ...moved, isOpen: () => false });
    expect(existsSync(join(from, "oren.db"))).toBe(true);
  });

  test("a home oren already has is left alone, and so is a machine that never had fx", () => {
    move();
    expect(existsSync(to)).toBe(false);
    fxHome();
    openDatabase(join(to, "oren.db")).close();
    move();
    expect(existsSync(join(from, "fx.db"))).toBe(true);
  });
});

describe("moveProfile", () => {
  test("the window's storage moves, without the old process's lock", () => {
    const old = join(root, "fx");
    const profile = join(root, "oren");
    mkdirSync(join(old, "Local Storage"), { recursive: true });
    writeFileSync(join(old, "Local Storage", "drafts"), "hello");
    writeFileSync(join(old, "SingletonLock"), "");
    mkdirSync(profile);
    moveProfile(old, profile);
    expect(readFileSync(join(profile, "Local Storage", "drafts"), "utf8")).toBe("hello");
    expect(existsSync(join(profile, "SingletonLock"))).toBe(false);
    expect(existsSync(old)).toBe(false);
  });

  test("a profile oren already uses is kept", () => {
    const old = join(root, "fx");
    mkdirSync(join(old, "Local Storage"), { recursive: true });
    mkdirSync(join(root, "oren", "Local Storage"), { recursive: true });
    moveProfile(old, join(root, "oren"));
    expect(existsSync(old)).toBe(true);
  });
});
