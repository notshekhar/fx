import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { connectionsOf, DATABASE_CREATE_TOOL, DatabaseToolRow, queryResultOf, SQL_TOOL } from "./DatabaseToolRow";
import type { LoopToolEntry } from "./loopEntry";

const ANSWER = JSON.stringify({ connection: "Shop", type: "postgres", columns: ["id", "id"], rows: [[1, 2]], note: "Only the first 1 rows" });

describe("reading oren's database tools", () => {
  it("reads the connections a list, or a create, answered with", () => {
    const shop = { connection_id: "a", title: "Shop", type: "mysql", database: "shop" };
    expect(connectionsOf(JSON.stringify([shop]))).toEqual([{ id: "a", title: "Shop", type: "mysql" }]);
    expect(connectionsOf(JSON.stringify(shop))).toHaveLength(1);
    expect(connectionsOf("oops")).toEqual([]);
  });

  it("reads a query's rows, bare or in an MCP content list", () => {
    const result = { connection: "Shop", columns: ["id", "id"], rows: [[1, 2]], cut: true };
    expect(queryResultOf(ANSWER)).toEqual(result);
    expect(queryResultOf(JSON.stringify([{ type: "text", text: ANSWER }]))).toEqual(result);
    expect(queryResultOf(undefined)).toBeNull();
  });
});

describe("DatabaseToolRow", () => {
  const draw = (tool: Partial<LoopToolEntry>) =>
    renderToStaticMarkup(<DatabaseToolRow tool={{ isError: false, isPartial: false, args: {}, ...tool } as LoopToolEntry} />);

  it("shows which database a query ran on and how much it brought back", () => {
    const html = draw({ name: SQL_TOOL, args: { query: "SELECT\n  1" }, output: ANSWER });
    expect(html).toContain("Queried Shop");
    expect(html).toContain("SELECT 1");
    expect(html).toContain("1+ rows");
  });

  it("shows what a write changed", () => {
    const write = (rows_affected: number | null) => draw({ name: SQL_TOOL, output: JSON.stringify({ connection: "Tracker", type: "sqlite", done: "INSERT", rows_affected }) });
    expect(write(1)).toContain("Changed Tracker");
    expect(write(1)).toContain("1 row changed");
    expect(write(null)).toContain("Done");
  });

  it("never draws a new connection's password", () => {
    const args = { title: "Shop", password: "s3cret" };
    expect(draw({ name: DATABASE_CREATE_TOOL, args, isPartial: true })).not.toContain("s3cret");
    expect(draw({ name: DATABASE_CREATE_TOOL, args, isError: true, output: "no route" })).toContain("no route");
  });
});
