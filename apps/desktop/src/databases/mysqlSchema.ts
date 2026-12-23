/** Reads what is in a MySQL or MariaDB server. A MySQL "database" is what the panel calls a schema. */
import { type Cells, type ForeignKey, groupBy, rowsOf, type SchemaReader, type SchemaTable } from "./schema.js";

const NOT_SYSTEM = "NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')";

const SCHEMAS = `SELECT schema_name FROM information_schema.schemata WHERE schema_name ${NOT_SYSTEM} ORDER BY schema_name`;

const TABLES = `
  SELECT table_schema, table_name, table_type, table_rows FROM information_schema.tables
  WHERE table_schema ${NOT_SYSTEM} ORDER BY table_schema, table_name`;

const COLUMNS = `
  SELECT table_schema, table_name, column_name, column_type, is_nullable, column_default FROM information_schema.columns
  WHERE table_schema ${NOT_SYSTEM} ORDER BY table_schema, table_name, ordinal_position`;

const KEYS = `
  SELECT table_schema, table_name, constraint_name, column_name, referenced_table_schema, referenced_table_name, referenced_column_name
  FROM information_schema.key_column_usage
  WHERE table_schema ${NOT_SYSTEM} AND (constraint_name = 'PRIMARY' OR referenced_table_name IS NOT NULL)
  ORDER BY table_schema, table_name, constraint_name, ordinal_position`;

const INDEXES = `
  SELECT index_name, MIN(non_unique), GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ', ')
  FROM information_schema.statistics WHERE table_schema = ? AND table_name = ?
  GROUP BY index_name ORDER BY index_name = 'PRIMARY' DESC, index_name`;

const tableKey = (row: Cells) => JSON.stringify([row[0], row[1]]);

function foreignKeysOf(keys: readonly Cells[]): ForeignKey[] {
  const byName = groupBy(keys.filter((key) => key[5] !== null), (key) => key[2]!);
  return [...byName.values()].map((parts) => ({
    columns: parts.map((part) => part[3]!),
    schema: parts[0]![4]!,
    table: parts[0]![5]!,
    targetColumns: parts.map((part) => part[6]!),
  }));
}

function tablesFrom(tables: readonly Cells[], columns: readonly Cells[], keys: readonly Cells[]): SchemaTable[] {
  const columnsOf = groupBy(columns, tableKey);
  const keysOf = groupBy(keys, tableKey);
  return tables.map((table) => {
    const own = keysOf.get(tableKey(table)) ?? [];
    return {
      schema: table[0]!,
      name: table[1]!,
      kind: table[2]!.endsWith("VIEW") ? "view" : "table",
      rows: table[3] === null ? null : Number(table[3]),
      columns: (columnsOf.get(tableKey(table)) ?? []).map((column) => ({
        name: column[2]!,
        type: column[3]!,
        nullable: column[4] === "YES",
        default: column[5] ?? null,
      })),
      primaryKey: own.filter((key) => key[5] === null).map((key) => key[3]!),
      foreignKeys: foreignKeysOf(own),
    };
  });
}

export const mysqlSchema: SchemaReader = {
  async read(session) {
    const schemas = await rowsOf(session, SCHEMAS);
    const [current] = await rowsOf(session, "SELECT DATABASE()");
    const tables = await rowsOf(session, TABLES);
    const columns = await rowsOf(session, COLUMNS);
    const keys = await rowsOf(session, KEYS);
    return { schemas: schemas.map((row) => row[0]!), defaultSchema: current?.[0] ?? null, tables: tablesFrom(tables, columns, keys) };
  },

  async indexes(session, schema, table) {
    const rows = await rowsOf(session, INDEXES, [schema, table]);
    return rows.map(([name, nonUnique, columns]) => ({ name: name!, unique: nonUnique === "0", definition: columns ?? "" }));
  },
};
