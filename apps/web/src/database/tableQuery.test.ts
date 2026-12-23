import { describe, expect, it } from "vitest";

import type { SchemaTable } from "./api";
import { rowsAsText } from "./copyRows";
import { nextSort, sortRows } from "./sortRows";
import { columnIs, countQuery, FIRST_PAGE, pageQuery } from "./tableQuery";

const users: SchemaTable = { schema: "public", name: "Users", kind: "table", rows: null, columns: [], primaryKey: ["id"], foreignKeys: [] };

describe("pageQuery", () => {
  it("orders by the key so pages don't overlap", () => {
    expect(pageQuery("postgres", users, FIRST_PAGE)).toBe('SELECT * FROM "public"."Users" ORDER BY "id" LIMIT 501 OFFSET 0');
    expect(pageQuery("mysql", users, { where: "a = 1 -- note", sort: { column: "name", descending: true }, page: 2 })).toBe(
      "SELECT * FROM `public`.`Users` WHERE a = 1 -- note\n ORDER BY `name` DESC, `id` LIMIT 501 OFFSET 1000",
    );
    expect(countQuery("postgres", users, "")).toBe('SELECT count(*) FROM "public"."Users"');
  });

  it("filters by a value", () => {
    expect(columnIs("postgres", "Name", "it's")).toBe(`"Name" = 'it''s'`);
    expect(columnIs("postgres", "order", null)).toBe('"order" IS NULL');
  });
});

describe("rowsAsText", () => {
  const copied = { columns: ["id", "note"], rows: [["1", 'a, "b"\nc'], ["2", null]] };
  const target = { type: "postgres", table: "users" } as const;
  it("escapes for each format", () => {
    expect(rowsAsText(copied, "csv", target)).toBe('id,note\n1,"a, ""b""\nc"\n2,');
    expect(rowsAsText(copied, "tsv", target)).toBe('1\t"a, ""b""\nc"\n2\t');
    expect(JSON.parse(rowsAsText(copied, "json", target))).toEqual([{ id: "1", note: 'a, "b"\nc' }, { id: "2", note: null }]);
    expect(rowsAsText(copied, "markdown", target)).toBe('| id | note |\n| --- | --- |\n| 1 | a, "b" c |\n| 2 | NULL |');
    expect(rowsAsText(copied, "insert", target)).toBe(`INSERT INTO users (id, note) VALUES\n  ('1', 'a, "b"\nc'),\n  ('2', NULL);`);
  });
});

describe("sortRows", () => {
  it("sorts numbers by value and keeps NULL at one end", () => {
    const rows = [["10"], [null], ["9"], ["-1"]];
    expect(sortRows(rows, { column: 0, descending: false })).toEqual([["-1"], ["9"], ["10"], [null]]);
    expect(sortRows([["b2"], ["a"], ["b10"]], { column: 0, descending: true })).toEqual([["b10"], ["b2"], ["a"]]);
    expect(nextSort(nextSort(nextSort(null, 1), 1), 1)).toBeNull();
  });
});
