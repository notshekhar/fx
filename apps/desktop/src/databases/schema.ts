/** What is in a database, as the panel's explorer and completion need it. */
import type { DatabaseSession } from "./session.js";
import type { DatabaseType } from "./types.js";

export type TableKind = "table" | "view" | "materialized view" | "foreign table";

export interface SchemaColumn {
  readonly name: string;
  readonly type: string;
  readonly nullable: boolean;
  readonly default: string | null;
}

export interface ForeignKey {
  readonly columns: readonly string[];
  readonly schema: string;
  readonly table: string;
  readonly targetColumns: readonly string[];
}

export interface SchemaTable {
  readonly schema: string;
  readonly name: string;
  readonly kind: TableKind;
  /** The database's own estimate, or null when it has none. */
  readonly rows: number | null;
  readonly columns: readonly SchemaColumn[];
  readonly primaryKey: readonly string[];
  readonly foreignKeys: readonly ForeignKey[];
}

export interface DatabaseSchema {
  readonly schemas: readonly string[];
  /** Where a table name without a schema is looked up. */
  readonly defaultSchema: string | null;
  readonly tables: readonly SchemaTable[];
}

export interface TableIndex {
  readonly name: string;
  readonly unique: boolean;
  /** Its columns, or the whole definition where the database gives one. */
  readonly definition: string;
}

export interface SchemaReader {
  read(session: DatabaseSession): Promise<DatabaseSchema>;
  indexes(session: DatabaseSession, schema: string, table: string): Promise<TableIndex[]>;
}

export type Cells = readonly (string | null)[];

/** All rows of one of the readers' own queries. */
export async function rowsOf(session: DatabaseSession, query: string, params: readonly string[] = []): Promise<readonly Cells[]> {
  const [outcome] = await session.run(query, params, Number.MAX_SAFE_INTEGER - 1);
  return outcome?.kind === "rows" ? outcome.rows : [];
}

export function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

const postgres = async () => (await import("./postgresSchema.js")).postgresSchema;
const sqlite = async () => (await import("./sqliteSchema.js")).sqliteSchema;
const mysql = async () => (await import("./mysqlSchema.js")).mysqlSchema;

export function schemaReader(type: DatabaseType): Promise<SchemaReader> {
  if (type === "sqlite") return sqlite();
  return type === "mysql" ? mysql() : postgres();
}
