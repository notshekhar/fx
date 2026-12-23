/** The database panel's RPC over a real, throwaway Postgres. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { Databases } from "../databases/index.js";
import type { DatabaseSchema } from "../databases/schema.js";
import { databaseDrivers } from "../databases/drivers.js";
import { DatabaseSessions } from "../databases/sessions.js";
import { postgresPrograms, startPostgres, type TestPostgres } from "../databases/testing.js";
import { openStore } from "../store/index.js";
import { databasePanelHandlers } from "./handlers/databasePanel.js";

const programs = postgresPrograms();

interface Answer {
  results: { kind: string; statement: number; rows?: (string | null)[][]; more?: boolean; affected?: number | null; command?: string; message?: string; position?: number | null; columns?: unknown }[];
  notices: string[];
  transaction: string;
}

describe.skipIf(!programs)("the database panel", () => {
  let server: TestPostgres;
  let sessions: DatabaseSessions;
  let databases: Databases;
  let call: <T = Answer>(method: string, params: Record<string, unknown>) => Promise<T>;
  const run = (statements: string[], more: Record<string, unknown> = {}) => call("database.run", { sessionId: "tab", statements, ...more });

  beforeAll(async () => {
    server = await startPostgres(programs!);
    const store = openStore(":memory:");
    store.databases.add("pg", { ...server.config, title: "Test", agentAccess: "read" });
    store.databases.add("pg-full", { ...server.config, title: "Test", agentAccess: "full" });
    databases = new Databases(store.databases, databaseDrivers(undefined));
    sessions = new DatabaseSessions(store.databases, databaseDrivers(undefined).open);
    const handlers = databasePanelHandlers(sessions);
    call = async <T>(method: string, params: Record<string, unknown>) => (await handlers[method]!({ connectionId: "pg", ...params })) as T;
    await run([
      "CREATE TABLE users (id serial PRIMARY KEY, name text NOT NULL, admin bool DEFAULT false, big numeric)",
      `CREATE TABLE "Orders" (id int PRIMARY KEY, user_id int REFERENCES users (id), at timestamptz)`,
      "CREATE VIEW admins AS SELECT * FROM users WHERE admin",
      "INSERT INTO users (name, big) SELECT 'user ' || n, 12345678901234567890.10 FROM generate_series(1, 1200) n",
    ]);
  });

  afterAll(() => {
    sessions.closeAll();
    server.stop();
  });

  test("writes count, and rows arrive as the database wrote them, up to the limit", async () => {
    const { results } = await run(["UPDATE users SET admin = true WHERE id <= 3", "SELECT id, admin, big, null FROM users ORDER BY id"], { maxRows: 700 });
    expect(results[0]).toMatchObject({ kind: "done", command: "UPDATE", affected: 3 });
    expect(results[1]!.rows).toHaveLength(700);
    expect(results[1]).toMatchObject({ kind: "rows", more: true, statement: 1 });
    expect(results[1]!.rows![0]).toEqual(["1", "true", "12345678901234567890.10", null]);
    expect(results[1]!.columns).toContainEqual({ name: "big", type: "numeric" });
    const exact = await run(["SELECT * FROM users LIMIT 700"], { maxRows: 700 });
    expect(exact.results[0]).toMatchObject({ more: false });
  });

  test("a refused statement says where, stops the rest and leaves the connection usable", async () => {
    const { results, transaction } = await run(["SELECT 1", "SELECT nope FROM users", "DELETE FROM users"]);
    expect(results).toHaveLength(2);
    expect(results[1]).toMatchObject({ kind: "error", statement: 1, position: 7, message: 'column "nope" does not exist' });
    expect(transaction).toBe("none");
    expect((await run(["SELECT count(*) FROM users"])).results[0]!.rows).toEqual([["1200"]]);
  });

  test("a write whose returned rows aren't all read is still saved", async () => {
    await run(["CREATE TABLE cut (n int)"]);
    await run(["INSERT INTO cut SELECT generate_series(1, 50) RETURNING n"], { maxRows: 5 });
    expect((await call("database.run", { sessionId: "other", statements: ["SELECT count(*) FROM cut"] })).results[0]!.rows).toEqual([["50"]]);
  });

  test("manual commit keeps a transaction open, and other connections don't see it until it ends", async () => {
    const count = async () => (await call("database.run", { sessionId: "other", statements: ["SELECT count(*) FROM users WHERE name = 'new'"] })).results[0]!.rows![0]![0];
    expect((await run(["INSERT INTO users (name) VALUES ('new')"], { manualCommit: true })).transaction).toBe("open");
    expect(await count()).toBe("0");
    expect((await run(["SELECT nope"], { manualCommit: true })).transaction).toBe("failed");
    expect((await run(["ROLLBACK"])).transaction).toBe("none");
    await run(["INSERT INTO users (name) VALUES ('new')"], { manualCommit: true });
    expect((await run(["COMMIT"])).transaction).toBe("none");
    expect(await count()).toBe("1");
  });

  test("notices come with the run", async () => {
    expect((await run(["DO $$ BEGIN RAISE NOTICE 'hello; there'; END $$"])).notices).toEqual(["hello; there"]);
  });

  test("a running statement stops when asked, and the connection stays", async () => {
    const slow = run(["SELECT pg_sleep(20)"]);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await call("database.cancel", { sessionId: "tab" });
    expect((await slow).results[0]).toMatchObject({ kind: "error", message: "canceling statement due to user request" });
    expect((await run(["SELECT 1"])).results[0]!.rows).toEqual([["1"]]);
  });

  test("a connection the server cut is opened again by the next statement", async () => {
    await run(["SELECT pg_terminate_backend(pg_backend_pid())"]);
    expect((await run(["SELECT 1"])).results[0]!.rows).toEqual([["1"]]);
  });

  test("COPY from this computer is refused instead of hanging", async () => {
    expect((await run(["COPY users FROM STDIN"])).results[0]!.kind).toBe("error");
  });

  test("the schema has tables, views, types and keys", async () => {
    const schema = await call<DatabaseSchema>("database.schema", { sessionId: "browse" });
    expect(schema).toMatchObject({ schemas: ["public"], defaultSchema: "public" });
    const table = (name: string) => schema.tables.find((entry) => entry.name === name)!;
    expect(table("admins").kind).toBe("view");
    expect(table("users").primaryKey).toEqual(["id"]);
    expect(table("users").columns[0]).toEqual({ name: "id", type: "integer", nullable: false, default: "nextval('users_id_seq'::regclass)" });
    expect(table("Orders").columns.map(({ type }) => type)).toEqual(["integer", "integer", "timestamptz"]);
    expect(table("Orders").foreignKeys).toEqual([{ columns: ["user_id"], schema: "public", table: "users", targetColumns: ["id"] }]);
    expect(await call<unknown>("database.indexes", { sessionId: "browse", schema: "public", table: "users" })).toEqual([
      { name: "users_pkey", unique: true, definition: "CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)" },
    ]);
  });

  test("edits are saved together, or not at all", async () => {
    const edit = (edits: unknown[]) => call<unknown>("database.edit", { sessionId: "browse", schema: "public", table: "Orders", edits });
    const orders = async () => (await run([`SELECT id, user_id, at IS NULL FROM "Orders" ORDER BY id`])).results[0]!.rows;
    await edit([
      { kind: "insert", values: { id: "1", user_id: "1" } },
      { kind: "insert", values: { id: "2", user_id: "2" } },
      { kind: "update", key: { id: "1" }, values: { user_id: null, at: "2026-01-02 03:04:05+00" } },
    ]);
    expect(await orders()).toEqual([["1", null, "false"], ["2", "2", "true"]]);
    await expect(edit([{ kind: "delete", key: { id: "1" } }, { kind: "delete", key: { id: "99" } }])).rejects.toThrow("isn't there anymore");
    await expect(edit([{ kind: "delete", key: { id: "1" } }, { kind: "insert", values: { id: "x" } }])).rejects.toThrow("invalid input syntax");
    expect(await orders()).toHaveLength(2);
    await expect(edit([{ kind: "delete", key: {} }])).rejects.toThrow("primary key");
  });

  test("an agent writes only where the person allowed it, one saved statement at a time", async () => {
    const ask = async (id: string, query: string) => (await databases.query(id, query, 10)).result;
    expect(await ask("pg-full", "CREATE TABLE notes (id serial, what text)")).toMatchObject({ kind: "done" });
    expect(await ask("pg-full", "INSERT INTO notes (what) VALUES ('a'), ('b')")).toMatchObject({ command: "INSERT", affected: 2 });
    await expect(ask("pg-full", "INSERT INTO notes (what) VALUES ('c'); DROP TABLE notes")).rejects.toThrow("multiple commands");
    await expect(ask("pg-full", "BEGIN")).rejects.toThrow("Nothing was kept");
    await expect(ask("pg", "DELETE FROM notes")).rejects.toThrow("only read");
    expect(await ask("pg", "SELECT what FROM notes ORDER BY id")).toMatchObject({ rows: [["a"], ["b"]] });
  });
});
