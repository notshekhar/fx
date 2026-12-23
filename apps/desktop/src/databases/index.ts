/**
 * The person's database connections, as Settings tests them and agents query
 * them (mcp/tools/databases.ts). One connection per query: an agent asks a few
 * questions a turn, and nothing is left open between them.
 */
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";

import type { DatabaseConnections, DatabaseInput, DatabaseRow } from "../store/index.js";
import { runAgentStatement } from "./agentStatement.js";
import type { DatabaseDrivers } from "./drivers.js";
import { assertReadOnly } from "./readOnly.js";
import { createSqliteFile, existingSqliteFile, isInside, isMissing } from "./sqliteFile.js";
import type { DatabaseConfig, QueryRows } from "./types.js";

const QUERY_TIMEOUT_MS = 60_000;
/** A test is waited for in a dialog: a host that isn't there should say so soon. */
const TEST_TIMEOUT_MS = 10_000;

/** What a write did, when it brought no rows back. */
export interface WriteDone {
  readonly command: string;
  readonly affected: number | null;
}

export interface QueryAnswer {
  readonly connection: DatabaseRow;
  readonly result: QueryRows | WriteDone;
}

export class Databases {
  readonly #connections: DatabaseConnections;
  readonly #drivers: DatabaseDrivers;

  constructor(connections: DatabaseConnections, drivers: DatabaseDrivers) {
    this.#connections = connections;
    this.#drivers = drivers;
  }

  list(): DatabaseRow[] {
    return this.#connections.list();
  }

  /** `create`: a SQLite file that isn't there is started, empty. */
  add(input: DatabaseInput, create = false): DatabaseRow {
    if (input.type === "sqlite") {
      if (create) createSqliteFile(input.database);
      existingSqliteFile(input.database);
    }
    return this.#connections.add(randomUUID(), input);
  }

  /**
   * An agent's own connection. It can write only to a new SQLite file, which
   * has nothing in it to lose: write access to what is there is the person's to give.
   */
  async addForAgent(input: DatabaseInput, create: boolean): Promise<DatabaseRow> {
    this.#assertNotOurs(input);
    const isNew = input.type === "sqlite" && create && isMissing(input.database);
    if (!isNew) await this.test(input);
    return this.add({ ...input, agentAccess: isNew ? "full" : "read" }, create);
  }

  /** oren's own files hold every thread and the other connections' passwords. */
  #assertNotOurs({ type, database }: DatabaseInput): void {
    const store = this.#connections.storeFile();
    if (type === "sqlite" && store && isInside(database, dirname(store))) throw new Error("oren's own files can't be opened as a database here.");
  }

  async query(connectionId: string, query: string, maxRows: number): Promise<QueryAnswer> {
    const connection = this.#connections.get(connectionId);
    if (!connection) throw new Error(`No database connection ${connectionId}. Call list_db_connections for the ids.`);
    const limits = { maxRows, timeoutMs: QUERY_TIMEOUT_MS };
    if (connection.agentAccess === "read") {
      assertReadOnly(connection.type, query);
      return { connection, result: await this.#drivers.read[connection.type](connection, query, limits) };
    }
    const outcome = await runAgentStatement(this.#drivers.open[connection.type], connection, query, limits);
    return { connection, result: outcome.kind === "rows" ? { ...outcome, columns: outcome.columns.map(({ name }) => name) } : outcome };
  }

  /** Connects and runs `SELECT 1`; rejects with what went wrong. `create`: a SQLite file may still be missing. */
  async test(config: DatabaseConfig, create = false): Promise<void> {
    if (create && config.type === "sqlite" && isMissing(config.database)) return;
    await this.#drivers.read[config.type](config, "SELECT 1", { maxRows: 1, timeoutMs: TEST_TIMEOUT_MS });
  }
}
