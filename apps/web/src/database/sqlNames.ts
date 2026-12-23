/** Writing names into SQL: quoted only when the database would misread them bare. */
import type { DatabaseType } from "~/loop/databases";

import { SQL_KEYWORDS } from "./sqlKeywords";

const PLAIN_NAME: Readonly<Record<DatabaseType, RegExp>> = {
  // Postgres folds a bare name to lower case, so one with capitals needs quotes.
  postgres: /^[a-z_][a-z0-9_$]*$/,
  redshift: /^[a-z_][a-z0-9_$]*$/,
  mysql: /^[A-Za-z_][A-Za-z0-9_$]*$/,
  sqlite: /^[A-Za-z_][A-Za-z0-9_$]*$/,
};

const KEYWORDS: ReadonlySet<string> = new Set([...SQL_KEYWORDS, "USER", "CHECK", "COLUMN", "CONSTRAINT", "FOREIGN", "INTERVAL", "KEY", "KEYS", "RANK", "ROWS", "SCHEMA"]);

export function quoteName(type: DatabaseType, name: string): string {
  return type === "mysql" ? `\`${name.replaceAll("`", "``")}\`` : `"${name.replaceAll('"', '""')}"`;
}

export function sqlName(type: DatabaseType, name: string): string {
  return PLAIN_NAME[type].test(name) && !KEYWORDS.has(name.toUpperCase()) ? name : quoteName(type, name);
}

export function sqlLiteral(type: DatabaseType, value: string): string {
  const quoted = `'${value.replaceAll("'", "''")}'`;
  return type === "mysql" ? quoted.replaceAll("\\", "\\\\") : quoted;
}

/** The table's name as a query needs it: with its schema unless it is the default one. */
export function sqlTableName(type: DatabaseType, table: { schema: string; name: string }, defaultSchema: string | null): string {
  const name = sqlName(type, table.name);
  return table.schema === defaultSchema ? name : `${sqlName(type, table.schema)}.${name}`;
}
