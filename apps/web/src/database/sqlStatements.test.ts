import { describe, expect, it } from "vitest";

import type { DatabaseType } from "~/loop/databases";

import { changesSchema, riskOf, splitStatements, statementAt } from "./sqlStatements";

const texts = (sql: string, type: DatabaseType = "postgres") => splitStatements(sql, type).map(({ text }) => text);

describe("splitStatements", () => {
  it("splits at semicolons that end a statement, and only those", () => {
    expect(texts(`SELECT ';' ; -- a; b\nSELECT "a;b" /* ; /* ; */ ; */ FROM t;;\n`)).toEqual(["SELECT ';'", `SELECT "a;b" /* ; /* ; */ ; */ FROM t`]);
    expect(texts("DO $$ BEGIN x; END $$; CREATE FUNCTION f() AS $fn$ a; $$ b; $fn$; SELECT 1")).toEqual([
      "DO $$ BEGIN x; END $$",
      "CREATE FUNCTION f() AS $fn$ a; $$ b; $fn$",
      "SELECT 1",
    ]);
    expect(texts(`SELECT E'it\\'s;'; SELECT 'a\\'; SELECT 2`)).toEqual([`SELECT E'it\\'s;'`, "SELECT 'a\\'", "SELECT 2"]);
  });

  it("reads MySQL its own way", () => {
    expect(texts("SELECT 'a\\';b'; # c;\nSELECT `x;y`, 5--3; SELECT 1", "mysql")).toEqual(["SELECT 'a\\';b'", "SELECT `x;y`, 5--3", "SELECT 1"]);
    expect(texts("DELIMITER //\nCREATE PROCEDURE p() BEGIN SELECT 1; SELECT 2; END//\nDELIMITER ;\nCALL p();", "mysql")).toEqual([
      "CREATE PROCEDURE p() BEGIN SELECT 1; SELECT 2; END",
      "CALL p()",
    ]);
  });

  it("keeps a SQLite trigger's body with it", () => {
    const trigger = "CREATE TEMP TRIGGER t AFTER INSERT ON a BEGIN SELECT CASE WHEN 1 THEN 2 END; DELETE FROM b; END";
    expect(texts(`${trigger}; SELECT 1; SELECT 2`, "sqlite")).toEqual([trigger, "SELECT 1", "SELECT 2"]);
    expect(texts("CREATE TABLE trigger (a); SELECT 1", "sqlite")).toHaveLength(2);
  });

  it("nothing to run in blanks and comments", () => {
    expect(texts(" \n-- only a comment\n;")).toEqual([]);
  });
});

describe("statementAt", () => {
  const sql = "SELECT 1;\n\n-- the second\nSELECT 2;\n\n";
  const statements = splitStatements(sql, "postgres");
  const at = (caret: number) => statementAt(statements, caret)?.text;

  it("is the one the caret is in or right after, the next from a gap, else the last", () => {
    expect(at(3)).toBe("SELECT 1");
    expect(at(9)).toBe("SELECT 1");
    expect(at(15)).toBe("SELECT 2");
    expect(at(sql.length)).toBe("SELECT 2");
    expect(statementAt([], 0)).toBeNull();
  });
});

describe("riskOf", () => {
  it("asks about statements that reach the whole table", () => {
    expect(riskOf("delete from users", "postgres")).toContain("every row");
    expect(riskOf("UPDATE t SET a = 'where'", "postgres")).toContain("no WHERE");
    expect(riskOf("DROP TABLE t", "mysql")).toContain("table");
    expect(riskOf("DELETE FROM t WHERE id = 1", "postgres")).toBeNull();
    expect(riskOf("SELECT 'drop table'", "postgres")).toBeNull();
  });
});

it("changesSchema", () => {
  expect(changesSchema("/* x */ create table t (a int)", "postgres")).toBe(true);
  expect(changesSchema("INSERT INTO t VALUES (1)", "postgres")).toBe(false);
});
