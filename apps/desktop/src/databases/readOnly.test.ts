/** What the first read-only guard lets through and refuses, per SQL dialect. */
import { describe, expect, test } from "bun:test";

import { assertReadOnly } from "./readOnly.js";
import type { DatabaseType } from "./types.js";

const ALLOWED: ReadonlyArray<[DatabaseType, string]> = [
  ["postgres", "SELECT * FROM users LIMIT 100"],
  ["postgres", "  -- newest first\n (select 1);  "],
  ["postgres", "WITH t AS (SELECT 1 AS n) SELECT * FROM t"],
  ["postgres", "EXPLAIN ANALYZE SELECT * FROM orders"],
  ["postgres", "SELECT replace(name, 'a', 'b'), 'insert; into -- it' FROM t"],
  ["postgres", `SELECT "into", data #> '{a;b}' FROM t`],
  ["postgres", "SELECT $$ into; $$, E'it\\'s; into'"],
  ["sqlite", "PRAGMA table_info(users)"],
  ["sqlite", "SELECT `a;b`, [c;d], '\\' FROM t -- ; x"],
  ["mysql", "SHOW TABLES"],
  ["mysql", "SELECT 'it\\'s; into' # into;\n, `into` FROM t"],
];

const REFUSED: ReadonlyArray<[DatabaseType, string]> = [
  ["postgres", ""],
  ["postgres", "-- nothing"],
  ["postgres", "INSERT INTO users VALUES (1)"],
  ["postgres", "/* sneaky */ DeLeTe FROM users"],
  ["postgres", "SELECT 1; DROP TABLE users"],
  // `#` is an operator in Postgres, and a backslash is an ordinary character in its strings.
  ["postgres", "SELECT 1 # 2; COMMIT; DROP TABLE users"],
  ["postgres", "SELECT '\\'; COMMIT; DROP TABLE users; --'"],
  ["postgres", "SELECT * INTO copy FROM users"],
  ["postgres", "COPY users TO PROGRAM 'sh'"],
  ["postgres", "SELECT pg_read_file('/etc/passwd')"],
  ["postgres", `SELECT "a'", "pg_read_file"('/etc/passwd'), "'"`],
  ["sqlite", "ATTACH '/tmp/x.db' AS x"],
  ["sqlite", "VACUUM INTO '/tmp/x.db'"],
  ["sqlite", "SELECT '\\'; DROP TABLE users; --'"],
  ["mysql", "SELECT * FROM users INTO OUTFILE '/tmp/x'"],
  ["mysql", "SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */"],
  ["mysql", "SELECT LOAD_FILE('/etc/passwd')"],
];

describe("assertReadOnly", () => {
  for (const [type, query] of ALLOWED) test(`${type} allows: ${query}`, () => expect(() => assertReadOnly(type, query)).not.toThrow());
  for (const [type, query] of REFUSED) test(`${type} refuses: ${query}`, () => expect(() => assertReadOnly(type, query)).toThrow());
});
