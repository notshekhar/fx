/**
 * Reads what is in a Postgres or Redshift database. Only catalog columns both
 * have: Redshift's catalog is Postgres 8's, so keys are matched up here rather
 * than with `unnest … WITH ORDINALITY`.
 */
import { type Cells, type ForeignKey, groupBy, rowsOf, type SchemaReader, type SchemaTable, type TableKind } from "./schema.js";
import type { DatabaseSession } from "./session.js";

const OWN_SCHEMAS = "n.nspname NOT IN ('information_schema') AND n.nspname !~ '^pg_'";

const RELATIONS = `
  SELECT c.oid, n.nspname, c.relname, c.relkind, c.reltuples::bigint
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f') AND ${OWN_SCHEMAS}
  ORDER BY n.nspname, c.relname`;

const COLUMNS = `
  SELECT a.attrelid, a.attnum, a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull,
    (SELECT pg_catalog.pg_get_expr(d.adbin, d.adrelid) FROM pg_catalog.pg_attrdef d WHERE d.adrelid = a.attrelid AND d.adnum = a.attnum)
  FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE a.attnum > 0 AND NOT a.attisdropped AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND ${OWN_SCHEMAS}
  ORDER BY a.attrelid, a.attnum`;

const KEYS = `
  SELECT k.conrelid, k.contype, k.conkey, k.confrelid, k.confkey
  FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_namespace n ON n.oid = k.connamespace
  WHERE k.contype IN ('p', 'f') AND ${OWN_SCHEMAS}
  ORDER BY k.conname`;

const SCHEMAS = `SELECT n.nspname FROM pg_catalog.pg_namespace n WHERE ${OWN_SCHEMAS} ORDER BY n.nspname`;

const INDEXES = `
  SELECT i.relname, x.indisunique, pg_catalog.pg_get_indexdef(x.indexrelid)
  FROM pg_catalog.pg_index x
    JOIN pg_catalog.pg_class i ON i.oid = x.indexrelid JOIN pg_catalog.pg_class c ON c.oid = x.indrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = $1 AND c.relname = $2
  ORDER BY x.indisprimary DESC, i.relname`;

const KINDS: Readonly<Record<string, TableKind>> = { v: "view", m: "materialized view", f: "foreign table" };

/** The names people write, for the long ones the standard gave: `timestamp(3) with time zone` is `timestamptz(3)`. */
function shortType(type: string): string {
  return type
    .replace(/\b(timestamp|time)(\(\d\))? with time zone/, "$1tz$2")
    .replace(/ without time zone/, "")
    .replace(/\bcharacter varying/, "varchar");
}

/** `{1,3}`, as the catalog writes a key's column numbers. */
const numbersOf = (list: string | null) => (list ?? "").replace(/[{}]/g, "").split(",").filter(Boolean);

/** Turns catalog ids and column numbers into names. */
class Names {
  readonly #relations: ReadonlyMap<string, Cells>;
  readonly #columns: ReadonlyMap<string, string>;

  constructor(relations: readonly Cells[], columns: readonly Cells[]) {
    this.#relations = new Map(relations.map((row) => [row[0]!, row]));
    this.#columns = new Map(columns.map(([table, number, name]) => [`${table}.${number}`, name!]));
  }

  columns(table: string | null, numbers: string | null): string[] {
    return numbersOf(numbers).flatMap((number) => this.#columns.get(`${table}.${number}`) ?? []);
  }

  foreignKey([table, , columns, target, targetColumns]: Cells): ForeignKey[] {
    const relation = this.#relations.get(target ?? "");
    if (!relation) return [];
    return [{ columns: this.columns(table!, columns!), schema: relation[1]!, table: relation[2]!, targetColumns: this.columns(target!, targetColumns!) }];
  }
}

function tablesFrom(relations: readonly Cells[], columns: readonly Cells[], keys: readonly Cells[]): SchemaTable[] {
  const names = new Names(relations, columns);
  const columnsOf = groupBy(columns, (row) => row[0]!);
  const keysOf = groupBy(keys, (row) => row[0]!);
  return relations.map(([id, schema, name, kind, estimate]) => {
    const own = keysOf.get(id!) ?? [];
    const primary = own.find((key) => key[1] === "p");
    // -1: never analyzed. A view has no estimate either, and says 0.
    const counted = KINDS[kind!] === undefined && Number(estimate) >= 0;
    return {
      schema: schema!,
      name: name!,
      kind: KINDS[kind!] ?? "table",
      rows: counted ? Number(estimate) : null,
      columns: (columnsOf.get(id!) ?? []).map((column) => ({
        name: column[2]!,
        type: shortType(column[3]!),
        nullable: column[4] !== "true",
        default: column[5] ?? null,
      })),
      primaryKey: primary ? names.columns(id!, primary[2]!) : [],
      foreignKeys: own.filter((key) => key[1] === "f").flatMap((key) => names.foreignKey(key)),
    };
  });
}

async function defaultSchemaOf(session: DatabaseSession): Promise<string | null> {
  const [row] = await rowsOf(session, "SELECT current_schema()");
  return row?.[0] ?? null;
}

export const postgresSchema: SchemaReader = {
  async read(session) {
    const schemas = await rowsOf(session, SCHEMAS);
    const relations = await rowsOf(session, RELATIONS);
    const columns = await rowsOf(session, COLUMNS);
    const keys = await rowsOf(session, KEYS);
    return {
      schemas: schemas.map((row) => row[0]!),
      defaultSchema: await defaultSchemaOf(session),
      tables: tablesFrom(relations, columns, keys),
    };
  },

  async indexes(session, schema, table) {
    const rows = await rowsOf(session, INDEXES, [schema, table]);
    return rows.map(([name, unique, definition]) => ({ name: name!, unique: unique === "true", definition: definition! }));
  },
};
