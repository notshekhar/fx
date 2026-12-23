import { beforeEach, describe, expect, it } from "vitest";

import type { SchemaTable } from "./api";
import { explorerRows } from "./explorerRows";
import { useDatabaseWorkspace } from "./workspaceStore";

const workspace = () => useDatabaseWorkspace.getState();
const users = { connectionId: "a", schema: "public", table: "users" };
const orders = { ...users, table: "orders" };

beforeEach(() => useDatabaseWorkspace.setState({ tabs: [], activeTabId: null, history: {}, expanded: [] }));

describe("the workspace", () => {
  it("a table looked at gives its tab to the next one, unless it was kept", () => {
    workspace().openTable(users, false);
    const id = workspace().openTable(orders, false);
    expect(workspace().tabs).toEqual([{ id, kind: "table", ...orders, preview: true }]);
    workspace().keepTable(id);
    workspace().openTable(users, false);
    expect(workspace().tabs).toHaveLength(2);
    expect(workspace().openTable(orders, false)).toBe(id);
    expect(workspace().activeTabId).toBe(id);
  });

  it("closing the tab on screen shows the one beside it", () => {
    const [one, two, three] = [workspace().openQuery("a"), workspace().openQuery("a"), workspace().openQuery("b")];
    workspace().activate(two);
    workspace().closeTabs([two]);
    expect(workspace().activeTabId).toBe(one);
    expect(workspace().openQuery("a")).toBeTruthy();
    expect(workspace().tabs.at(-1)).toMatchObject({ title: "Query 2" });
    workspace().keepConnections(["b"]);
    expect(workspace().tabs.map(({ id }) => id)).toEqual([three]);
  });

  it("remembers a query once, newest first", () => {
    for (const sql of ["one", "two", "one"]) workspace().remember("a", sql);
    expect(workspace().history).toEqual({ a: ["one", "two"] });
  });
});

describe("explorerRows", () => {
  const table = (schema: string, name: string): SchemaTable => ({
    schema, name, kind: "table", rows: 1, primaryKey: [], foreignKeys: [],
    columns: [{ name: "id", type: "int", nullable: false, default: null }, { name: `${name}_at`, type: "date", nullable: true, default: null }],
  });
  const connections = [{ id: "a", title: "Shop", type: "postgres", host: "h", port: 1, database: "d", user: "u", ssl: false, agentAccess: "read", hasPassword: false } as const];
  const rows = (schemas: string[], search = "", expanded: string[] = ["a"]) =>
    explorerRows({
      connections, search, expanded,
      schemas: { a: { loading: false, error: null, schema: { schemas, defaultSchema: null, tables: schemas.flatMap((name) => [table(name, "users"), table(name, "orders")]) } } },
    }).map((row) => `${" ".repeat(row.depth)}${row.kind === "column" ? row.column.name : row.kind === "table" ? row.table.name : row.kind === "schema" ? row.name : row.kind}`);

  it("shows schemas only when there is a choice of them", () => {
    expect(rows(["public"])).toEqual(["connection", " users", " orders"]);
    expect(rows(["public", "audit"])).toEqual(["connection", " public", " audit"]);
    expect(rows(["public"], "", [])).toEqual(["connection"]);
  });

  it("search opens what it finds, down to columns", () => {
    expect(rows(["public"], "orders_")).toEqual(["connection", " orders", "  orders_at"]);
    expect(rows(["public"], "USER")).toEqual(["connection", " users"]);
    expect(rows(["public"], "nope")).toEqual(["connection", " note"]);
  });
});
