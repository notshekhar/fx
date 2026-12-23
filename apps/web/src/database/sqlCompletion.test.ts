import { describe, expect, it } from "vitest";

import type { DatabaseSchema, SchemaTable } from "./api";
import { suggestSql } from "./sqlCompletion";

const table = (name: string, columns: string[], extra: Partial<SchemaTable> = {}): SchemaTable => ({
  schema: "public",
  name,
  kind: "table",
  rows: null,
  columns: columns.map((column) => ({ name: column, type: "int", nullable: true, default: null })),
  primaryKey: ["id"],
  foreignKeys: [],
  ...extra,
});

const schema: DatabaseSchema = {
  schemas: ["public", "audit"],
  defaultSchema: "public",
  tables: [
    table("users", ["id", "name", "Email"]),
    table("orders", ["id", "user_id", "total"], { foreignKeys: [{ columns: ["user_id"], schema: "public", table: "users", targetColumns: ["id"] }] }),
    table("log", ["id", "what"], { schema: "audit" }),
  ],
};

/** `|` is the caret. */
function suggest(text: string) {
  const caret = text.indexOf("|");
  return suggestSql({ sql: text.replace("|", ""), caret, type: "postgres", schema });
}
const labels = (text: string, kinds?: string[]) =>
  suggest(text)?.suggestions.filter(({ kind }) => !kinds || kinds.includes(kind)).map(({ label }) => label);
const inserted = (text: string, label: string) => {
  const found = suggest(text)?.suggestions.find((entry) => entry.label === label);
  return found?.insert ?? found?.label;
};

describe("suggestSql", () => {
  it("offers the columns of tables named later in the statement, first", () => {
    expect(labels("SELECT | FROM users", ["column", "key"])).toEqual(["id", "name", "Email"]);
    expect(inserted("SELECT | FROM users", "Email")).toBe('"Email"');
  });

  it("only looks at the statement the caret is in", () => {
    expect(labels("SELECT * FROM orders; SELECT | FROM users; SELECT 1", ["column", "key"])).toEqual(["id", "name", "Email"]);
    expect(labels("SELECT * FROM orders;|", ["column", "key"])).toEqual([]);
  });

  it("writes a column two tables share with its table", () => {
    expect(inserted("SELECT | FROM users u JOIN orders o ON true", "id")).toBe("u.id");
    expect(inserted("SELECT | FROM users u, orders o", "total")).toBe("total");
  });

  it("offers tables after FROM and JOIN, with a schema when it isn't the default one", () => {
    expect(suggest("SELECT * FROM |")).toMatchObject({ eager: true });
    expect(labels("SELECT * FROM us|")).toEqual(["users", "orders", "log", "public", "audit"]);
    expect(labels("SELECT * FROM users, |")).toContain("orders");
    expect(inserted("SELECT * FROM users JOIN |", "log")).toBe("audit.log");
  });

  it("after a dot offers what the name before it holds", () => {
    expect(labels("SELECT o.| FROM orders AS o")).toEqual(["id", "user_id", "total"]);
    expect(labels("SELECT * FROM audit.|")).toEqual(["log"]);
    expect(labels("SELECT nope.| FROM users")).toEqual([]);
  });

  it("after ON offers the condition the foreign key gives", () => {
    expect(labels("SELECT * FROM users u JOIN orders o ON |", ["join"])).toEqual(["o.user_id = u.id"]);
    expect(labels("SELECT * FROM orders JOIN users ON |", ["join"])).toEqual(["orders.user_id = users.id"]);
  });

  it("keeps the case the word was started in", () => {
    expect(labels("sel|", ["keyword"])).toContain("select");
    expect(labels("SEL|", ["keyword"])).toContain("SELECT");
    expect(inserted("SELECT cou|", "count")).toBe("count(");
  });

  it("stays quiet inside strings and comments", () => {
    expect(suggest("SELECT 'us|' FROM users")).toBeNull();
    expect(suggest("SELECT 1 /* us| */")).toBeNull();
    expect(suggest("SELECT 1 -- us|")).toBeNull();
  });
});
