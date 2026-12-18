import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { openStore, type Store } from "./index.js";

const dirs: string[] = [];
const opened: Store[] = [];

function freshStore(now: () => number = Date.now): { store: Store; path: string } {
  const dir = mkdtempSync(join(tmpdir(), "fx-store-"));
  dirs.push(dir);
  const path = join(dir, "nested", "fx.db");
  const store = openStore(path, now);
  opened.push(store);
  return { store, path };
}

function clock(start = 1_000): () => number {
  let t = start;
  return () => t++;
}

afterEach(() => {
  for (const store of opened.splice(0)) store.db.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const session = (id: string, cwd = "/p") => ({ id, cwd, provider: "claude-code", model: "claude-code/sonnet" });

describe("sessions", () => {
  test("lists newest first, filters by folder, ids and archive state", () => {
    const { store } = freshStore(clock());
    store.sessions.create(session("a"));
    store.sessions.create(session("b", "/q"));
    store.sessions.touch("a");
    expect(store.sessions.list().map((s) => s.id)).toEqual(["a", "b"]);
    expect(store.sessions.list({ cwd: "/q" }).map((s) => s.id)).toEqual(["b"]);
    expect(store.sessions.list({ ids: ["b"] }).map((s) => s.id)).toEqual(["b"]);
    expect(store.sessions.list({ ids: [] })).toEqual([]);

    store.sessions.setArchived("a", true);
    expect(store.sessions.list().map((s) => s.id)).toEqual(["b"]);
    expect(store.sessions.list({ archived: true }).map((s) => s.id)).toEqual(["a"]);
    expect(store.sessions.list({ archived: "all" })).toHaveLength(2);
  });

  test("keeps only the first user message as the fallback title", () => {
    const { store } = freshStore();
    store.sessions.create(session("a"));
    store.sessions.noteFirstUserMessage("a", "fix the build");
    store.sessions.noteFirstUserMessage("a", "and the tests");
    expect(store.sessions.get("a")?.firstUserMessage).toBe("fix the build");
  });

  test("deleting a session takes its messages and usage with it", () => {
    const { store } = freshStore();
    store.sessions.create(session("a"));
    store.messages.save("a", { id: "m1", role: "user", format: 1, body: { text: "x" } });
    store.usage.record({
      sessionId: "a",
      agent: "claude",
      model: "m",
      inputTokens: 1,
      outputTokens: 1,
      cachedTokens: 0,
      costUsd: 0.5,
    });
    store.sessions.delete("a");
    expect(store.messages.list("a")).toEqual([]);
    expect(store.usage.totals()).toEqual([]);
  });

  test("projects group active sessions by folder", () => {
    const { store } = freshStore(clock());
    store.sessions.create(session("a"));
    store.sessions.create(session("b", "/q"));
    store.sessions.create(session("c"));
    expect(store.sessions.projects().map(({ cwd, count }) => ({ cwd, count }))).toEqual([
      { cwd: "/p", count: 2 },
      { cwd: "/q", count: 1 },
    ]);
  });
});

describe("messages", () => {
  test("a turn saved again keeps its place and its format", () => {
    const { store } = freshStore(clock());
    store.sessions.create(session("a"));
    store.messages.save("a", { id: "u1", role: "user", format: 1, body: { text: "hi" } });
    store.messages.save("a", { id: "t1", role: "assistant", format: 1, body: { text: "he" } });
    store.messages.save("a", { id: "u2", role: "user", format: 2, body: { text: "more" } });
    store.messages.save("a", { id: "t1", role: "assistant", format: 1, body: { text: "hello" } });
    expect(store.messages.list("a")).toEqual([
      { id: "u1", role: "user", format: 1, body: { text: "hi" } },
      { id: "t1", role: "assistant", format: 1, body: { text: "hello" } },
      { id: "u2", role: "user", format: 2, body: { text: "more" } },
    ]);
  });
});

describe("settings", () => {
  test("round-trips JSON and undefined removes a key", () => {
    const { store } = freshStore();
    store.settings.set("compaction", { claude: { auto: false } });
    store.settings.set("theme", "dark");
    expect(store.settings.get("compaction")).toEqual({ claude: { auto: false } });
    store.settings.set("theme", undefined);
    expect(store.settings.all()).toEqual({ compaction: { claude: { auto: false } } });
  });
});

describe("usage", () => {
  test("totals per agent and model keep cost null when no turn priced it", () => {
    const { store } = freshStore();
    store.sessions.create(session("a"));
    const turn = { sessionId: "a", inputTokens: 10, outputTokens: 5, cachedTokens: 2 };
    store.usage.record({ ...turn, agent: "claude", model: "opus", costUsd: 0.25 });
    store.usage.record({ ...turn, agent: "claude", model: "opus", costUsd: 0.5 });
    store.usage.record({ ...turn, agent: "codex", model: "gpt", costUsd: null });
    expect(store.usage.totals()).toEqual([
      { agent: "claude", model: "opus", turns: 2, inputTokens: 20, outputTokens: 10, cachedTokens: 4, costUsd: 0.75 },
      { agent: "codex", model: "gpt", turns: 1, inputTokens: 10, outputTokens: 5, cachedTokens: 2, costUsd: null },
    ]);
  });
});

describe("migrations", () => {
  test("reopening keeps data and a newer schema is refused", () => {
    const { store, path } = freshStore();
    store.sessions.create(session("a"));
    store.db.close();
    opened.splice(opened.indexOf(store), 1);

    const again = openStore(path);
    opened.push(again);
    expect(again.sessions.get("a")?.provider).toBe("claude-code");
    again.db.close();
    opened.splice(opened.indexOf(again), 1);

    const raw = new DatabaseSync(path);
    raw.exec("PRAGMA user_version = 99");
    raw.close();
    expect(() => openStore(path)).toThrow(/newer fx/);
  });

  test("artifacts made before they had a folder take their thread's", () => {
    const { store, path } = freshStore();
    store.sessions.create({ ...session("a"), cwd: "/work/app" });
    store.db.close();
    opened.splice(opened.indexOf(store), 1);

    // Back to schema 3: an artifact row with no cwd, as fx wrote them then.
    const raw = new DatabaseSync(path);
    raw.exec("DROP INDEX artifacts_by_cwd; ALTER TABLE artifacts DROP COLUMN cwd; PRAGMA user_version = 3;");
    raw.exec("INSERT INTO artifacts (id, session_id, title, kind, content, created_at, updated_at) VALUES ('x', 'a', 'Old', 'html', '<p/>', 1, 1)");
    raw.close();

    const again = openStore(path);
    opened.push(again);
    expect(again.artifacts.inFolder("/work/app").map((artifact) => artifact.id)).toEqual(["x"]);
  });
});
