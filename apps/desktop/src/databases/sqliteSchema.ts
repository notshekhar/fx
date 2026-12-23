/** Reads what is in a SQLite file. Its one schema is called `main`. */
import type { DatabaseSession } from "./session.js";
import { type Cells, type ForeignKey, groupBy, rowsOf, type SchemaReader, type SchemaTable } from "./schema.js";

const SCHEMA = "main";

// Without the tables SQLite and its virtual tables keep for themselves.
const TABLES = `
  SELECT name, type FROM pragma_table_list
  WHERE schema = '${SCHEMA}' AND type <> 'shadow' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name`;

const COLUMN = "c.name, c.type, c.\"notnull\", c.dflt_value, c.pk";
/** `hidden = 1`: a virtual table's inner columns. */
const COLUMNS = `
  SELECT t.name, ${COLUMN} FROM pragma_table_list t JOIN pragma_table_xinfo(t.name) c
  WHERE t.schema = '${SCHEMA}' AND t.type <> 'view' AND c.hidden <> 1 ORDER BY t.name, c.cid`;
const VIEW_COLUMNS = `SELECT ?1, ${COLUMN} FROM pragma_table_xinfo(?1) c ORDER BY c.cid`;

const FOREIGN_KEYS = `
  SELECT t.name, k.id, k."table", k."from", k."to" FROM pragma_table_list t JOIN pragma_foreign_key_list(t.name) k
  WHERE t.schema = '${SCHEMA}' AND t.type = 'table' ORDER BY t.name, k.id, k.seq`;

const INDEXES = `
  SELECT i.name, i."unique", (SELECT group_concat(coalesce(c.name, 'expression'), ', ') FROM pragma_index_info(i.name) c)
  FROM pragma_index_list(?) i ORDER BY i.origin = 'pk' DESC, i.name`;

/** A view over a table that is gone can't say its columns, and mustn't hide the others. */
async function viewColumns(session: DatabaseSession, tables: readonly Cells[]): Promise<Cells[]> {
  const columns: Cells[] = [];
  for (const [name, type] of tables) {
    if (type === "view") columns.push(...(await rowsOf(session, VIEW_COLUMNS, [name!]).catch(() => [])));
  }
  return columns;
}

function primaryKeyOf(columns: readonly Cells[]): string[] {
  const inKey = columns.filter((column) => column[5] !== "0");
  return inKey.toSorted((a, b) => Number(a[5]) - Number(b[5])).map((column) => column[1]!);
}

/** `primaryKeys`: what a key that names no target columns points at. */
function foreignKeysOf(rows: readonly Cells[], primaryKeys: ReadonlyMap<string, readonly string[]>): ForeignKey[] {
  return [...groupBy(rows, (row) => row[1]!).values()].map((parts) => {
    const table = parts[0]![2]!;
    const named = parts.flatMap((part) => (part[4] === null ? [] : [part[4]!]));
    return {
      columns: parts.map((part) => part[3]!),
      schema: SCHEMA,
      table,
      targetColumns: named.length > 0 ? named : (primaryKeys.get(table) ?? []),
    };
  });
}

function tablesFrom(tables: readonly Cells[], columns: readonly Cells[], keys: readonly Cells[]): SchemaTable[] {
  const columnsOf = groupBy(columns, (row) => row[0]!);
  const keysOf = groupBy(keys, (row) => row[0]!);
  const primaryKeys = new Map([...columnsOf].map(([table, own]) => [table, primaryKeyOf(own)]));
  return tables.map(([name, type]) => ({
    schema: SCHEMA,
    name: name!,
    kind: type === "view" ? "view" : "table",
    // SQLite keeps no count, and counting reads the whole table.
    rows: null,
    columns: (columnsOf.get(name!) ?? []).map((column) => ({
      name: column[1]!,
      type: (column[2] ?? "").toLowerCase(),
      nullable: column[3] === "0",
      default: column[4] ?? null,
    })),
    primaryKey: primaryKeys.get(name!) ?? [],
    foreignKeys: foreignKeysOf(keysOf.get(name!) ?? [], primaryKeys).filter(({ targetColumns }) => targetColumns.length > 0),
  }));
}

export const sqliteSchema: SchemaReader = {
  async read(session) {
    const tables = await rowsOf(session, TABLES);
    const columns = [...(await rowsOf(session, COLUMNS)), ...(await viewColumns(session, tables))];
    return { schemas: [SCHEMA], defaultSchema: SCHEMA, tables: tablesFrom(tables, columns, await rowsOf(session, FOREIGN_KEYS)) };
  },

  async indexes(session, _schema, table) {
    const rows = await rowsOf(session, INDEXES, [table]);
    return rows.map(([name, unique, columns]) => ({ name: name!, unique: unique === "1", definition: columns ?? "" }));
  },
};
