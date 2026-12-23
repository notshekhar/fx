/** Queries on Postgres and Redshift, which speaks the same protocol. */
import { Client, types } from "pg";
import Cursor from "pg-cursor";

import { withDeadline } from "./deadline.js";
import { CONNECT_TIMEOUT_MS, type DatabaseConfig, type QueryRows, type RunQuery } from "./types.js";

/**
 * Dates and times stay as the database writes them: node-postgres would turn
 * them into this computer's time zone. By OID: date, time, timestamp,
 * timestamptz, timetz.
 */
const DATE_TYPES: ReadonlySet<number> = new Set([1082, 1083, 1114, 1184, 1266]);

const cellTypes = {
  getTypeParser: ((oid: number, format?: "text") =>
    DATE_TYPES.has(oid) ? (value: string) => value : types.getTypeParser(oid, format)) as typeof types.getTypeParser,
};

/** A connection that isn't open yet; `connect()` opens it. */
export function clientFor(config: DatabaseConfig): Client {
  // Redshift is always encrypted. Managed databases' certificates don't chain
  // to the system's, so this is `sslmode=require`: encrypted, not verified.
  const encrypted = config.ssl || config.type === "redshift";
  return new Client({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    ssl: encrypted ? { rejectUnauthorized: false } : false,
    keepAlive: true,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  });
}

/** Reads through a cursor: `SELECT *` on a huge table brings only the rows asked for. */
async function readRows(client: Client, query: string, maxRows: number): Promise<QueryRows> {
  // The cursor's protocol also refuses a second statement after a `;`.
  const cursor = client.query(new Cursor<unknown[]>(query, [], { rowMode: "array", types: cellTypes }));
  const { rows, fields } = await new Promise<{ rows: unknown[][]; fields: readonly { name: string }[] }>((resolve, reject) => {
    cursor.read(maxRows + 1, (error, rows, result) => (error ? reject(error) : resolve({ rows, fields: result.fields })));
  });
  await cursor.close();
  return { columns: fields.map((field) => field.name), rows: rows.slice(0, maxRows), more: rows.length > maxRows };
}

export const runPostgresQuery: RunQuery = async (config, query, { maxRows, timeoutMs }) => {
  const client = clientFor(config);
  // A connection cut while idle is an `error` event, which unheard would end oren.
  client.on("error", () => undefined);
  const end = () => client.end().catch(() => undefined);
  const work = async () => {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    // So the server stops too when the deadline cuts the connection.
    await client.query(`SET LOCAL statement_timeout = ${Math.floor(timeoutMs)}`);
    return readRows(client, query, maxRows);
  };
  try {
    return await withDeadline(work(), timeoutMs, () => void end());
  } finally {
    // Leaving without a COMMIT rolls the transaction back.
    void end();
  }
};
