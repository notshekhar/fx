import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { openStore, type Store } from "./index.js";

const dirs: string[] = [];
const opened: Store[] = [];

function freshStore(now: () => number = Date.now): { store: Store; path: string } {
  const dir = mkdtempSync(join(tmpdir(), "oren-store-"));
  dirs.push(dir);
  const path = join(dir, "nested", "oren.db");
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

  test("deleting a session takes its messages and turns, but not what they cost", () => {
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
    expect(store.usage.forSession("a").turns).toBe(0);
    // Money spent stays spent: Usage's totals keep a deleted thread's turns.
    expect(store.usage.costStats().lifetimeUsd).toBe(0.5);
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

describe("usage totals", () => {
  const HOUR = 60 * 60 * 1000;
  /** Local noon on a date, so a test's days don't depend on the machine's zone. */
  const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12).getTime();
  const turn = (costUsd: number | null, agent = "claude-code") => ({
    sessionId: "a",
    agent,
    model: "opus",
    inputTokens: 100,
    outputTokens: 50,
    cachedTokens: 0,
    costUsd,
  });

  test("today, the last 7 days, the month and lifetime split by the local calendar", () => {
    let now = noon(2026, 11, 20);
    const { store } = freshStore(() => now);
    store.sessions.create(session("a"));
    store.usage.record(turn(1)); // Nov 20: lifetime only
    now = noon(2026, 12, 3);
    store.usage.record(turn(2)); // Dec 3: month, not the last 7 days
    now = noon(2026, 12, 15);
    store.usage.record(turn(4)); // Dec 15: last 7 days
    now = noon(2026, 12, 18);
    store.usage.record(turn(8)); // today
    store.usage.record(turn(null, "codex-cli")); // tokens, no price
    expect(store.usage.costStats()).toEqual({
      todayUsd: 8,
      last7Usd: 12,
      monthUsd: 14,
      lifetimeUsd: 15,
      lifetimeTokens: 750,
      lifetimeTurns: 5,
      byAgent: [
        { agent: "claude-code", usd: 15, tokens: 600, turns: 4 },
        { agent: "codex-cli", usd: null, tokens: 150, turns: 1 },
      ],
    });
  });

  test("tokens add up per local day for the heatmap", () => {
    let now = noon(2026, 12, 17);
    const { store } = freshStore(() => now);
    store.sessions.create(session("a"));
    store.usage.record(turn(1));
    now += HOUR;
    store.usage.record(turn(1));
    now = noon(2026, 12, 18);
    store.usage.record(turn(1));
    expect([...store.usage.dailyTokens()]).toEqual([
      ["2026-12-17", 300],
      ["2026-12-18", 150],
    ]);
  });

  test("the totals match adding up every turn", () => {
    let now = noon(2026, 12, 1);
    const { store } = freshStore(() => now);
    store.sessions.create(session("a"));
    for (let i = 0; i < 200; i++) {
      now += 37 * 60 * 1000;
      store.usage.record({ ...turn(i % 3 === 0 ? null : 0.01 * i), inputTokens: i, outputTokens: 2 * i });
    }
    const raw = store.db
      .prepare("SELECT COUNT(*) AS turns, SUM(input_tokens + output_tokens) AS tokens, SUM(cost_usd) AS usd FROM usage")
      .get() as { turns: number; tokens: number; usd: number };
    const stats = store.usage.costStats();
    expect(stats.lifetimeTurns).toBe(raw.turns);
    expect(stats.lifetimeTokens).toBe(raw.tokens);
    expect(stats.lifetimeUsd).toBeCloseTo(raw.usd, 9);
  });
});

const UNDO_14_TO_15 = "DROP TABLE api_project_collections; DROP TABLE api_collections; DROP TABLE api_secrets; DROP TABLE api_history;";
/** Undoes migrations 15 and 14 (API collections), 13 and 12 (database connections), 11 (machines), 10 (running costs), 9 (automation), 8 (goals, interrupted turns, snooze) and 7 (worktrees and checkpoints), so a test can rebuild an older schema. */
const UNDO_7_TO_15 =
  `${UNDO_14_TO_15} DROP TABLE database_connections; DROP TABLE machines; DROP TABLE paired_devices; ` +
  "ALTER TABLE agent_sessions DROP COLUMN cost_total; " +
  "DROP TABLE workflow_runs; DROP TABLE workflows; DROP TABLE webhook_deliveries; DROP TABLE scheduled_task_runs; DROP TABLE scheduled_tasks; " +
  "DROP TABLE goals; DROP TABLE interrupted_turns; ALTER TABLE sessions DROP COLUMN snoozed_until; ALTER TABLE sessions DROP COLUMN snoozed_at; " +
  "DROP TABLE checkpoints; ALTER TABLE sessions DROP COLUMN worktree_path; ALTER TABLE sessions DROP COLUMN branch;";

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
    expect(() => openStore(path)).toThrow(/newer oren/);
  });

  test("API collections from before they belonged to projects can be opened in one", () => {
    const { store, path } = freshStore();
    store.db.close();
    opened.splice(opened.indexOf(store), 1);

    // Back to schema 14, as a dev build of oren left it.
    const raw = new DatabaseSync(path);
    raw.exec("DROP TABLE api_project_collections; DROP INDEX api_history_by_root; ALTER TABLE api_collections ADD COLUMN opened_at INTEGER NOT NULL DEFAULT 0; PRAGMA user_version = 14;");
    raw.close();

    const again = openStore(path);
    opened.push(again);
    again.apis.add("/work/app", "/work/app/API");
    expect(again.apis.roots("/work/app")).toEqual(["/work/app/API"]);
  });

  test("artifacts made before they had a folder take their thread's", () => {
    const { store, path } = freshStore();
    store.sessions.create({ ...session("a"), cwd: "/work/app" });
    store.db.close();
    opened.splice(opened.indexOf(store), 1);

    // Back to schema 3: an artifact row with no cwd, as oren wrote them then.
    const raw = new DatabaseSync(path);
    raw.exec(UNDO_7_TO_15);
    raw.exec("DROP TABLE agent_sessions; DROP TRIGGER usage_daily_insert; DROP TABLE usage_daily; DROP INDEX usage_by_session;");
    raw.exec("DROP INDEX artifacts_by_cwd; ALTER TABLE artifacts DROP COLUMN cwd; PRAGMA user_version = 3;");
    raw.exec("INSERT INTO artifacts (id, session_id, title, kind, content, created_at, updated_at) VALUES ('x', 'a', 'Old', 'html', '<p/>', 1, 1)");
    raw.close();

    const again = openStore(path);
    opened.push(again);
    expect(again.artifacts.inFolder("/work/app").map((artifact) => artifact.id)).toEqual(["x"]);
  });

  test("turns recorded before the rollup existed are counted when it is built", () => {
    const { store, path } = freshStore(() => new Date(2026, 11, 18, 12).getTime());
    store.sessions.create(session("a"));
    const old = { sessionId: "a", agent: "claude-code", model: null, inputTokens: 7, outputTokens: 3, cachedTokens: 1 };
    store.usage.record({ ...old, costUsd: 0.5 });
    store.usage.record({ ...old, costUsd: 0.25 });
    store.db.close();
    opened.splice(opened.indexOf(store), 1);

    // Back to schema 4: the turns are there, the rollup and its trigger are not.
    const raw = new DatabaseSync(path);
    raw.exec(UNDO_7_TO_15);
    raw.exec("DROP TABLE agent_sessions; DROP TRIGGER usage_daily_insert; DROP TABLE usage_daily; DROP INDEX usage_by_session; PRAGMA user_version = 4;");
    raw.close();

    const again = openStore(path, () => new Date(2026, 11, 18, 13).getTime());
    opened.push(again);
    expect(again.usage.totals()).toEqual([
      { agent: "claude-code", model: null, turns: 2, inputTokens: 14, outputTokens: 6, cachedTokens: 2, costUsd: 0.75 },
    ]);
    again.usage.record({ ...old, costUsd: 1 });
    expect(again.usage.costStats().todayUsd).toBe(1.75);
  });

  test("a thread's agent session from before sessions were kept per agent has seen the whole thread", () => {
    const { store, path } = freshStore();
    store.sessions.create(session("a"));
    store.sessions.create(session("b"));
    store.messages.save("a", { id: "m1", role: "user", format: 1, body: {} });
    store.messages.save("a", { id: "m2", role: "assistant", format: 1, body: {} });
    store.sessions.setAcpSession("a", "codex", "acp-a");
    store.db.close();
    opened.splice(opened.indexOf(store), 1);

    // Back to schema 5: one agent session per thread, in the sessions row.
    const raw = new DatabaseSync(path);
    raw.exec(UNDO_7_TO_15);
    raw.exec("DROP TABLE agent_sessions; PRAGMA user_version = 5;");
    raw.close();

    const again = openStore(path);
    opened.push(again);
    expect(again.agentSessions.get("a", "codex")).toEqual({ agent: "codex", acpSession: "acp-a", seenId: "m2", costTotal: null });
    expect(again.agentSessions.get("b", "codex")).toBeUndefined();
  });

  test("agent sessions from before schema 10 start from what their turns cost, and context readings name their agent", () => {
    const { store, path } = freshStore();
    store.sessions.create(session("a"));
    store.agentSessions.save("a", "claude-code", "acp-a");
    store.agentSessions.save("a", "codex-cli", "acp-b");
    const turn = { sessionId: "a", agent: "claude-code", model: null, inputTokens: 1, outputTokens: 1, cachedTokens: 0 };
    store.usage.record({ ...turn, costUsd: 0.5 });
    store.usage.record({ ...turn, costUsd: 0.25 });
    store.sessions.create(session("o"));
    store.sessions.setAcpSession("o", "opencode", "acp-o");
    store.sessions.setContext("o", { used: 9, lastTurn: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0, reasoning: 6 }, limits: [] });
    store.db.close();
    opened.splice(opened.indexOf(store), 1);
    const raw = new DatabaseSync(path);
    raw.exec(UNDO_14_TO_15);
    raw.exec("DROP TABLE database_connections; DROP TABLE machines; DROP TABLE paired_devices; ALTER TABLE agent_sessions DROP COLUMN cost_total; PRAGMA user_version = 9;");
    raw.close();

    const again = openStore(path);
    opened.push(again);
    expect(again.agentSessions.get("a", "claude-code")?.costTotal).toBe(0.75);
    expect(again.agentSessions.get("a", "codex-cli")?.costTotal).toBeNull();
    // Its context reading names the agent, and opencode's output holds the reasoning.
    expect(again.sessions.get("o")?.context).toEqual({
      used: 9,
      agent: "opencode",
      lastTurn: { input: 1, output: 8, cacheRead: 0, cacheWrite: 0, reasoning: 6 },
    });
  });
});
