/** SQLite connections over real files: the agents' tools, and the panel's RPC. */
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { databaseDrivers } from "../databases/drivers.js";
import { Databases } from "../databases/index.js";
import type { DatabaseSchema } from "../databases/schema.js";
import { DatabaseSessions } from "../databases/sessions.js";
import { McpSession } from "../mcp/protocol.js";
import { databaseTools } from "../mcp/tools/databases.js";
import { openStore } from "../store/index.js";
import { databasePanelHandlers } from "./handlers/databasePanel.js";
import { databaseHandlers } from "./handlers/databases.js";

const WORKER = fileURLToPath(new URL("../databases/sqliteWorker.ts", import.meta.url));

interface Answer {
  results: { kind: string; rows?: (string | null)[][]; more?: boolean; affected?: number | null; message?: string; position?: number | null; columns?: unknown }[];
  transaction: string;
}

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function setUp() {
  const dir = mkdtempSync(join(tmpdir(), "oren-sqlite-"));
  const store = openStore(join(dir, "home", "oren.db"));
  const drivers = databaseDrivers(WORKER);
  const databases = new Databases(store.databases, drivers);
  const sessions = new DatabaseSessions(store.databases, drivers.open);
  cleanups.push(() => {
    sessions.closeAll();
    store.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const handlers = { ...databaseHandlers(store.databases, databases, sessions), ...databasePanelHandlers(sessions) };
  const call = async <T = Answer>(method: string, params: Record<string, unknown>) => (await handlers[method]!(params)) as T;
  const mcp = new McpSession(() => databaseTools(databases), { sessionId: "thread" }, { name: "oren", version: "0", instructions: "" });
  const tool = async (name: string, args: Record<string, unknown>) => {
    const response = await mcp.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    const { content, isError } = (response as { result: { content: { text: string }[]; isError?: boolean } }).result;
    return isError ? { error: content[0]!.text } : (JSON.parse(content[0]!.text) as Record<string, unknown>);
  };
  const add = async (agentAccess: string) => {
    const file = join(dir, `${agentAccess}.db`);
    const { id } = await call<{ id: string }>("database.add", { title: "Tracker", type: "sqlite", database: file, agentAccess, create: true });
    const run = (statements: string[], more: Record<string, unknown> = {}) => call("database.run", { connectionId: id, sessionId: "tab", statements, ...more });
    const sql = (query: string) => tool("sql", { connection_id: id, query });
    return { id, file, run, sql };
  };
  return { dir, call, tool, add };
}

describe("an agent on a SQLite file", () => {
  test("starts a tracker, writes to it and reads it back", async () => {
    const { dir, tool } = setUp();
    const made = await tool("create_connection", { title: "Expenses", type: "sqlite", database: join(dir, "new", "expenses.db"), create: true });
    expect(made).toMatchObject({ type: "sqlite", access: "read and write" });
    const sql = (query: string) => tool("sql", { connection_id: made["connection_id"], query });
    await sql("CREATE TABLE expenses (id INTEGER PRIMARY KEY, amount REAL, what TEXT)");
    expect(await sql("INSERT INTO expenses (amount, what) VALUES (200, 'lunch'), (12.5, 'tea')")).toMatchObject({ done: "INSERT", rows_affected: 2 });
    expect(await sql("SELECT * FROM expenses")).toMatchObject({ columns: ["id", "amount", "what"], rows: [["1", "200.0", "lunch"], ["2", "12.5", "tea"]] });
    expect(await sql("DELETE FROM expenses WHERE id = 1 RETURNING what")).toMatchObject({ rows: [["lunch"]] });
    expect(await sql("SELECT count(*) FROM expenses")).toMatchObject({ rows: [["1"]] });
  });

  test("gets a file that is there read only, and none that is missing or oren's own", async () => {
    const { dir, tool, add } = setUp();
    const { file } = await add("full");
    const args = { title: "Mine", type: "sqlite", create: true, agentAccess: "full" };
    expect(await tool("create_connection", { ...args, database: file })).toMatchObject({ access: "read only" });
    expect(await tool("create_connection", { ...args, create: false, database: join(dir, "typo.db") })).toEqual({ error: expect.stringContaining("no file") });
    symlinkSync(join(dir, "home"), join(dir, "link"));
    for (const database of [join(dir, "home", "oren.db"), join(dir, "link", "oren.db"), join(dir, "home", "new.db")]) {
      expect(await tool("create_connection", { ...args, database })).toEqual({ error: expect.stringContaining("oren's own") });
    }
    writeFileSync(join(dir, "notes.txt"), "not a database ".repeat(100));
    expect(await tool("create_connection", { ...args, database: join(dir, "notes.txt") })).toEqual({ error: "file is not a database" });
  });

  test("can't write where the person left it read only, however the write is dressed", async () => {
    const { add } = setUp();
    const { run, sql } = await add("read");
    await run(["CREATE TABLE t (a)", "INSERT INTO t VALUES (1)"]);
    expect(await sql("DELETE FROM t")).toEqual({ error: expect.stringContaining("only read") });
    expect(await sql("WITH x AS (SELECT 1) DELETE FROM t WHERE a IN x")).toEqual({ error: "attempt to write a readonly database" });
    expect(await sql("PRAGMA user_version = 5")).toEqual({ error: "attempt to write a readonly database" });
    expect(await sql("SELECT count(*) FROM t")).toMatchObject({ rows: [["1"]] });
  });

  test("with full access stays in its file, one saved statement at a time", async () => {
    const { dir, add } = setUp();
    const { file, sql } = await add("full");
    await sql("CREATE TABLE t (a)");
    expect(await sql(`ATTACH '${join(dir, "home", "oren.db")}' AS o`)).toEqual({ error: expect.stringMatching(/authori[sz]ed/) });
    expect(await sql(`VACUUM INTO '${file}.copy'`)).toEqual({ error: expect.stringContaining("denied") });
    expect(existsSync(`${file}.copy`)).toBe(false);
    expect(await sql("VACUUM")).toMatchObject({ done: "VACUUM" });
    expect(await sql("INSERT INTO t VALUES (1); DROP TABLE t")).toEqual({ error: "Send one statement at a time." });
    expect(await sql("BEGIN")).toEqual({ error: expect.stringContaining("Nothing was kept") });
    await sql("CREATE TRIGGER tr AFTER INSERT ON t BEGIN UPDATE t SET a = a + 1; SELECT 1; END; -- done");
    await sql("INSERT INTO t VALUES (1)");
    expect(await sql("SELECT a FROM t")).toMatchObject({ rows: [["2"]] });
  });
});

describe("the panel on a SQLite file", () => {
  test("shows values as SQLite holds them, and where a statement is wrong", async () => {
    const { run } = await setUp().add("read");
    await run(["CREATE TABLE t (id INTEGER PRIMARY KEY, r REAL, b BLOB)", "INSERT INTO t VALUES (9007199254740993, 1, x'00ff'), (1, 0.1, NULL), (2, 1e300, NULL)"]);
    const { results } = await run(["SELECT id, id, r, b FROM t ORDER BY id DESC", "SELECT nope FROM t"], { maxRows: 2 });
    expect(results[0]).toMatchObject({ rows: [["9007199254740993", "9007199254740993", "1.0", "0x00ff"], ["2", "2", "1e+300", null]], more: true });
    expect(results[0]!.columns).toContainEqual({ name: "r", type: "REAL" });
    expect(results[1]).toMatchObject({ kind: "error", message: "no such column: nope", position: 7 });
  });

  test("reads tables, views, keys and indexes", async () => {
    const { call, add } = setUp();
    const { id, run } = await add("read");
    await run([
      "CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT 'x')",
      "CREATE TABLE orders (a INT, b INT, user_id INT REFERENCES users, PRIMARY KEY (b, a))",
      "CREATE INDEX by_user ON orders (user_id)",
      "CREATE TABLE gone (z)",
      "CREATE VIEW broken AS SELECT z FROM gone",
      "CREATE VIEW names AS SELECT name FROM users",
      "DROP TABLE gone",
    ]);
    const schema = await call<DatabaseSchema>("database.schema", { connectionId: id, sessionId: "browse" });
    expect(schema).toMatchObject({ schemas: ["main"], defaultSchema: "main" });
    expect(schema.tables.map(({ name, kind, columns }) => [name, kind, columns.length])).toEqual([["broken", "view", 0], ["names", "view", 1], ["orders", "table", 3], ["users", "table", 2]]);
    const [, , orders, users] = schema.tables;
    expect(orders).toMatchObject({ primaryKey: ["b", "a"], foreignKeys: [{ columns: ["user_id"], schema: "main", table: "users", targetColumns: ["id"] }] });
    expect(users!.columns[1]).toEqual({ name: "name", type: "text", nullable: false, default: "'x'" });
    const indexes = await call<unknown[]>("database.indexes", { connectionId: id, sessionId: "browse", schema: "main", table: "orders" });
    expect(indexes).toEqual([{ name: "sqlite_autoindex_orders_1", unique: true, definition: "b, a" }, { name: "by_user", unique: false, definition: "user_id" }]);
  });

  test("saves a grid's edits together, bytes included, or none of them", async () => {
    const { call, add } = setUp();
    const { id, run } = await add("read");
    await run(["CREATE TABLE t (id INTEGER PRIMARY KEY, n INT, b BLOB)", "INSERT INTO t VALUES (1, 1, NULL), (2, 2, NULL)"]);
    const edit = (edits: unknown[]) => call("database.edit", { connectionId: id, sessionId: "browse", schema: "main", table: "t", binary: ["b"], edits });
    await edit([{ kind: "update", key: { id: "1" }, values: { n: "10", b: "0x00ff" } }, { kind: "delete", key: { id: "2" } }, { kind: "insert", values: { n: "3" } }]);
    await expect(edit([{ kind: "update", key: { id: "1" }, values: { n: "11" } }, { kind: "delete", key: { id: "99" } }])).rejects.toThrow("isn't there");
    expect((await run(["SELECT id, n, typeof(n), b FROM t"])).results[0]!.rows).toEqual([["1", "10", "integer", "0x00ff"], ["2", "3", "integer", null]]);
  });

  test("a statement that never ends can be stopped, and what wasn't committed is undone", async () => {
    const { call, add } = setUp();
    const { run } = await add("read");
    await run(["CREATE TABLE t (a)"]);
    expect(await run(["INSERT INTO t VALUES (1)"], { manualCommit: true })).toMatchObject({ transaction: "open" });
    const endless = run(["WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT count(*) FROM n"]);
    await Bun.sleep(300);
    await call("database.cancel", { sessionId: "tab" });
    expect(await endless).toMatchObject({ results: [{ kind: "error", message: expect.stringContaining("Stopped") }], transaction: "none" });
    expect((await run(["SELECT count(*) FROM t"])).results[0]!.rows).toEqual([["0"]]);
  });
});
