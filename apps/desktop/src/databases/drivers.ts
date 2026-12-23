/**
 * What runs SQL on each type of database. Imported on first use: the drivers
 * are more code than the rest of core, and most launches never need them.
 */
import type { OpenSession } from "./session.js";
import type { DatabaseType, RunQuery } from "./types.js";

export interface DatabaseDrivers {
  /** A connection that may do whatever its login may. */
  readonly open: Readonly<Record<DatabaseType, OpenSession>>;
  /** One query on a connection the database itself holds to reading. */
  readonly read: Readonly<Record<DatabaseType, RunQuery>>;
}

const openPostgres: OpenSession = async (config) => (await import("./postgresSession.js")).openPostgresSession(config);
const openMysql: OpenSession = async (config) => (await import("./mysqlSession.js")).openMysqlSession(config);
const readPostgres: RunQuery = async (...query) => (await import("./postgres.js")).runPostgresQuery(...query);
const readMysql: RunQuery = async (...query) => (await import("./mysql.js")).runMysqlQuery(...query);

/** `sqliteWorker`: the script a SQLite file is opened with (sqliteWorker.ts). */
export function databaseDrivers(sqliteWorker: string | undefined): DatabaseDrivers {
  const worker = () => {
    if (!sqliteWorker) throw new Error("SQLite files can't be opened here.");
    return sqliteWorker;
  };
  const openSqlite: OpenSession = async (...file) => (await import("./sqliteSession.js")).sqliteOpener(worker())(...file);
  const readSqlite: RunQuery = async (...query) => (await import("./sqliteSession.js")).sqliteReader(worker())(...query);
  return {
    open: { postgres: openPostgres, redshift: openPostgres, mysql: openMysql, sqlite: openSqlite },
    read: { postgres: readPostgres, redshift: readPostgres, mysql: readMysql, sqlite: readSqlite },
  };
}
