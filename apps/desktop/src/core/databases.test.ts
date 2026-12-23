/** Database connections at the core's seam: Settings' RPC and the agents' tools, over faked databases. */
import { describe, expect, test } from "bun:test";

import { Databases } from "../databases/index.js";
import { databaseDrivers } from "../databases/drivers.js";
import type { DatabaseConfig, QueryRows, RunQuery } from "../databases/types.js";
import { DatabaseSessions } from "../databases/sessions.js";
import { McpSession } from "../mcp/protocol.js";
import { databaseTools } from "../mcp/tools/databases.js";
import { openStore } from "../store/index.js";
import { databaseHandlers } from "./handlers/databases.js";
import { harness, replyScript } from "./testing.js";

const FORM = { title: "Shop", type: "postgres", host: "db.local", database: "shop", user: "reader", password: "s3cret" };

function setUp(answer: QueryRows | Error = { columns: ["n"], rows: [[1]], more: false }) {
  const store = openStore(":memory:");
  const asked: { config: DatabaseConfig; query: string; maxRows: number }[] = [];
  const runner: RunQuery = async (config, query, { maxRows }) => {
    asked.push({ config, query, maxRows });
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const { open } = databaseDrivers(undefined);
  const databases = new Databases(store.databases, { open, read: { postgres: runner, mysql: runner, redshift: runner, sqlite: runner } });
  const handlers = databaseHandlers(store.databases, databases, new DatabaseSessions(store.databases, open));
  const call = async <T>(method: string, params: Record<string, unknown> = {}) => (await handlers[method]!(params)) as T;
  const mcp = new McpSession(() => databaseTools(databases), { sessionId: "thread" }, { name: "oren", version: "0", instructions: "" });
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await mcp.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    const { content, isError } = (response as { result: { content: { text: string }[]; isError?: boolean } }).result;
    return { text: content[0]!.text, isError: isError === true };
  };
  return { asked, call, tool };
}

describe("database connections", () => {
  test("an agent lists them by id, title and type, and never sees how to log in", async () => {
    const { call, tool } = setUp();
    const { id } = await call<{ id: string }>("database.add", FORM);
    const { text } = await tool("list_db_connections");
    expect(JSON.parse(text)).toEqual([{ connection_id: id, title: "Shop", type: "postgres", database: "shop", access: "read only" }]);
  });

  test("an agent's query runs on the connection it names", async () => {
    const { asked, call, tool } = setUp();
    const { id } = await call<{ id: string }>("database.add", FORM);
    const { text } = await tool("sql", { connection_id: id, query: "SELECT 1 AS n" });
    expect(JSON.parse(text)).toEqual({ connection: "Shop", type: "postgres", columns: ["n"], rows: [[1]] });
    expect(asked).toEqual([{ config: expect.objectContaining({ host: "db.local", port: 5432, password: "s3cret" }), query: "SELECT 1 AS n", maxRows: 100 }]);
  });

  test("an agent can save a connection, but not one that doesn't connect", async () => {
    const good = setUp();
    const { text } = await good.tool("create_connection", { ...FORM, type: "mysql", ssl: true });
    expect(JSON.parse(text)).toEqual({ connection_id: expect.any(String), title: "Shop", type: "mysql", database: "shop", access: "read only" });
    expect(good.asked).toEqual([{ config: expect.objectContaining({ port: 3306, password: "s3cret", ssl: true }), query: "SELECT 1", maxRows: 1 }]);
    expect(await good.call<unknown[]>("database.list")).toHaveLength(1);

    const bad = setUp(new Error("password authentication failed"));
    expect(await bad.tool("create_connection", FORM)).toEqual({ text: "password authentication failed", isError: true });
    expect(await bad.call<unknown[]>("database.list")).toEqual([]);
  });

  test("a write or an unknown connection is an error the agent reads, and reaches no database", async () => {
    const { asked, call, tool } = setUp();
    const { id } = await call<{ id: string }>("database.add", FORM);
    expect(await tool("sql", { connection_id: id, query: "DROP TABLE users" })).toMatchObject({ isError: true });
    expect(await tool("sql", { connection_id: "nope", query: "SELECT 1" })).toMatchObject({ isError: true });
    expect(asked).toEqual([]);
  });

  test("a long answer is cut and says so", async () => {
    const { call, tool } = setUp({ columns: ["body"], rows: Array.from({ length: 100 }, () => ["x".repeat(5_000)]), more: false });
    const { id } = await call<{ id: string }>("database.add", FORM);
    const { text } = await tool("sql", { connection_id: id, query: "SELECT body FROM pages" });
    const answer = JSON.parse(text) as { rows: string[][]; note: string };
    expect(text.length).toBeLessThan(65_000);
    expect(answer.rows[0]![0]).toEndWith("… (5000 characters)");
    expect(answer.note).toStartWith(`Only the first ${answer.rows.length} rows`);
  });

  test("the window never gets the password, and an edit or a test that leaves it blank uses the saved one", async () => {
    const { asked, call } = setUp();
    const added = await call<{ id: string }>("database.add", FORM);
    expect(added).toMatchObject({ hasPassword: true });
    expect(JSON.stringify([added, await call("database.list")])).not.toContain("s3cret");
    await call("database.test", { ...FORM, id: added.id, password: "", port: 6000 });
    await call("database.update", { ...FORM, id: added.id, password: "", host: "db2.local" });
    await call("database.test", { ...FORM, id: added.id, password: "" });
    expect(asked.map(({ config }) => [config.port, config.password])).toEqual([[6000, "s3cret"], [5432, "s3cret"]]);
    expect(await call<unknown[]>("database.list")).toMatchObject([{ host: "db2.local", hasPassword: true }]);
    await call("database.remove", { id: added.id });
    expect(await call<unknown[]>("database.list")).toEqual([]);
  });

  test("oren's core answers for them", async () => {
    const { core } = harness(replyScript);
    expect(await core.call("database.list", {})).toEqual([]);
    await core.stop();
  });
});
