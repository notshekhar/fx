/** The database connections the person added in Settings → Databases. */
import type { DatabaseSync } from "node:sqlite";

import type { AgentAccess, DatabaseConfig, DatabaseType } from "../databases/types.js";

export interface DatabaseInput extends DatabaseConfig {
  readonly title: string;
  readonly agentAccess: AgentAccess;
}

export interface DatabaseRow extends DatabaseInput {
  readonly id: string;
}

interface RawDatabase {
  id: string;
  title: string;
  type: string;
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl: number;
  agent_access: string;
}

function toRow({ id, title, type, host, port, database, user, password, ssl, agent_access }: RawDatabase): DatabaseRow {
  return { id, title, type: type as DatabaseType, host, port, database, user, password, ssl: ssl === 1, agentAccess: agent_access as AgentAccess };
}

function values({ title, type, host, port, database, user, password, ssl, agentAccess }: DatabaseInput) {
  return [title, type, host, port, database, user, password, ssl ? 1 : 0, agentAccess] as const;
}

export class DatabaseConnections {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  /** The file oren keeps all this in; null for one in memory. */
  storeFile(): string | null {
    return this.#db.location();
  }

  list(): DatabaseRow[] {
    const rows = this.#db.prepare("SELECT * FROM database_connections ORDER BY created_at").all() as unknown as RawDatabase[];
    return rows.map(toRow);
  }

  get(id: string): DatabaseRow | null {
    const row = this.#db.prepare("SELECT * FROM database_connections WHERE id = ?").get(id) as RawDatabase | undefined;
    return row ? toRow(row) : null;
  }

  add(id: string, input: DatabaseInput): DatabaseRow {
    this.#db
      .prepare(
        `INSERT INTO database_connections (id, title, type, host, port, database, user, password, ssl, agent_access, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, ...values(input), this.#now());
    return { ...input, id };
  }

  update(id: string, input: DatabaseInput): DatabaseRow {
    this.#db
      .prepare(
        `UPDATE database_connections
         SET title = ?, type = ?, host = ?, port = ?, database = ?, user = ?, password = ?, ssl = ?, agent_access = ? WHERE id = ?`,
      )
      .run(...values(input), id);
    return { ...input, id };
  }

  remove(id: string): void {
    this.#db.prepare("DELETE FROM database_connections WHERE id = ?").run(id);
  }
}
