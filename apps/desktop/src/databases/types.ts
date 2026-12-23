/** The databases oren can query for an agent, and what a query answers with. */

export const DATABASE_TYPES = ["postgres", "mysql", "redshift", "sqlite"] as const;
export type DatabaseType = (typeof DATABASE_TYPES)[number];

export function isDatabaseType(value: unknown): value is DatabaseType {
  return DATABASE_TYPES.includes(value as DatabaseType);
}

export const DEFAULT_PORT: Readonly<Record<Exclude<DatabaseType, "sqlite">, number>> = { postgres: 5432, mysql: 3306, redshift: 5439 };

/** How long a host has to answer before it counts as not there. */
export const CONNECT_TIMEOUT_MS = 10_000;

/** What agents may do on a connection; the person may always do both. */
export const AGENT_ACCESS = ["read", "full"] as const;
export type AgentAccess = (typeof AGENT_ACCESS)[number];

/** How to reach one database. SQLite has only `database`, the path of its file; the rest is blank. */
export interface DatabaseConfig {
  readonly type: DatabaseType;
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
  readonly ssl: boolean;
}

export interface QueryLimits {
  readonly maxRows: number;
  readonly timeoutMs: number;
}

/** Rows as lists beside their column names, so two columns of one name both survive a join. */
export interface QueryRows {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
  /** The query had more rows than were asked for. */
  readonly more: boolean;
}

/**
 * Runs one statement on a connection of its own, which the database holds to
 * reading. Rejects, with the connection gone,
 * once `timeoutMs` has passed.
 */
export type RunQuery = (config: DatabaseConfig, query: string, limits: QueryLimits) => Promise<QueryRows>;
