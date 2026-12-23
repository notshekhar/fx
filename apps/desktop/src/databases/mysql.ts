/** Queries on MySQL and MariaDB. */
import { createConnection, type Connection, type FieldPacket } from "mysql2";

import { withDeadline } from "./deadline.js";
import { CONNECT_TIMEOUT_MS, type DatabaseConfig, type QueryRows, type RunQuery } from "./types.js";

export function connectionFor(config: DatabaseConfig): Connection {
  return createConnection({
    host: config.host,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    // Encrypted, not verified, like Postgres' `sslmode=require` (postgres.ts).
    ...(config.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
    connectTimeout: CONNECT_TIMEOUT_MS,
    multipleStatements: false,
    rowsAsArray: true,
    // As the database writes them, not in this computer's time zone.
    dateStrings: true,
    // A number JavaScript can't hold exactly comes as text.
    supportBigNumbers: true,
  });
}

export function execute(connection: Connection, statement: string): Promise<void> {
  return new Promise((resolve, reject) => {
    connection.query(statement, (error) => (error ? reject(error) : resolve()));
  });
}

/** Rows as they arrive, stopping at the limit instead of holding a whole table. */
function readRows(connection: Connection, query: string, maxRows: number): Promise<QueryRows> {
  return new Promise((resolve, reject) => {
    const rows: unknown[][] = [];
    let columns: string[] = [];
    const finish = (more: boolean) => resolve({ columns, rows, more });
    connection
      .query(query)
      .on("error", reject)
      .on("fields", (fields: FieldPacket[] | undefined) => {
        columns = (fields ?? []).map((field) => field.name);
      })
      .on("result", (row) => {
        if (rows.length < maxRows) rows.push(row as unknown as unknown[]);
        else finish(true);
      })
      .on("end", () => finish(false));
  });
}

export const runMysqlQuery: RunQuery = async (config, query, { maxRows, timeoutMs }) => {
  const connection = connectionFor(config);
  // A connection cut while idle is an `error` event, which unheard would end oren.
  connection.on("error", () => undefined);
  const work = async () => {
    // So the server stops too when the deadline cuts the connection. MariaDB
    // has no such variable; there the deadline alone ends the wait.
    await execute(connection, `SET SESSION max_execution_time = ${Math.floor(timeoutMs)}`).catch((error: { code?: string }) => {
      if (error.code !== "ER_UNKNOWN_SYSTEM_VARIABLE") throw error;
    });
    // The session, not START TRANSACTION READ ONLY: a DROP or ALTER commits
    // that transaction first and then runs (seen on MySQL 8.4).
    await execute(connection, "SET SESSION TRANSACTION READ ONLY");
    return readRows(connection, query, maxRows);
  };
  try {
    return await withDeadline(work(), timeoutMs, () => connection.destroy());
  } finally {
    // Drops the rows still arriving, too.
    connection.destroy();
  }
};
