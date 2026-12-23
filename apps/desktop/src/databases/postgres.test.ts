/** Queries against a real Postgres: what comes back, and that the server itself refuses writes. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Client } from "pg";

import { runPostgresQuery } from "./postgres.js";
import { postgresPrograms, startPostgres, type TestPostgres } from "./testing.js";

const LIMITS = { maxRows: 10, timeoutMs: 10_000 };
const STARTUP_MS = 60_000;
const programs = postgresPrograms();

describe.skipIf(!programs)("a Postgres connection", () => {
  let server: TestPostgres;
  const run = (query: string, limits = LIMITS) => runPostgresQuery(server.config, query, limits);

  beforeAll(async () => {
    server = await startPostgres(programs!);
    const client = new Client(server.config);
    await client.connect();
    await client.query("CREATE TABLE users (id bigint, name text, joined timestamp); INSERT INTO users VALUES (1, 'Asha', '2026-01-02 03:04:05')");
    await client.end();
  }, STARTUP_MS);
  afterAll(() => server?.stop());

  test("answers with columns and rows, both of two columns with one name, and times as stored", async () => {
    expect(await run("SELECT u.id, v.id, u.name, u.joined FROM users u JOIN users v USING (id)")).toEqual({
      columns: ["id", "id", "name", "joined"],
      rows: [["1", "1", "Asha", "2026-01-02 03:04:05"]],
      more: false,
    });
  });

  test("a query with no rows still names its columns", async () => {
    expect(await run("SELECT id FROM users WHERE false")).toEqual({ columns: ["id"], rows: [], more: false });
  });

  test("stops at the row limit and says there was more", async () => {
    // Not `FROM generate_series`: there Postgres writes every row to disk before the first one.
    const { rows, more } = await run("SELECT generate_series(1, 50000000)", { ...LIMITS, maxRows: 2 });
    expect({ rows, more }).toEqual({ rows: [[1], [2]], more: true });
  });

  // These go past assertReadOnly on purpose: the server has to refuse them alone.
  test("the server refuses writes and second statements", async () => {
    await expect(run("INSERT INTO users VALUES (2)")).rejects.toThrow(/read-only transaction/);
    await expect(run("WITH gone AS (DELETE FROM users RETURNING *) SELECT * FROM gone")).rejects.toThrow(/read-only transaction/);
    await expect(run("SELECT 1; COMMIT; DROP TABLE users")).rejects.toThrow(/multiple commands/);
    expect((await run("SELECT count(*)::int FROM users")).rows).toEqual([[1]]);
  });

  test("a query past its time is stopped, and leaves no connection behind", async () => {
    await expect(run("SELECT pg_sleep(30)", { ...LIMITS, timeoutMs: 300 })).rejects.toThrow(/did not answer|statement timeout/);
    await Bun.sleep(200);
    expect((await run("SELECT count(*)::int FROM pg_stat_activity WHERE backend_type = 'client backend'")).rows).toEqual([[1]]);
  });

  test("a wrong address says so", async () => {
    await expect(runPostgresQuery({ ...server.config, port: 1 }, "SELECT 1", LIMITS)).rejects.toThrow(/ECONNREFUSED|connect/i);
  });
});
