/** The explorer's tree as the flat list it draws. */
import type { DatabaseConnection } from "~/loop/databases";

import type { SchemaColumn, SchemaTable } from "./api";
import type { SchemaState } from "./schemaStore";

interface RowBase {
  readonly key: string;
  readonly depth: number;
  readonly connectionId: string;
}

export type ExplorerRow = RowBase &
  (
    | { readonly kind: "connection"; readonly connection: DatabaseConnection; readonly open: boolean; readonly state: SchemaState | undefined }
    | { readonly kind: "schema"; readonly name: string; readonly open: boolean; readonly tables: number }
    | { readonly kind: "table"; readonly table: SchemaTable; readonly open: boolean }
    | { readonly kind: "column"; readonly column: SchemaColumn; readonly table: SchemaTable }
    | { readonly kind: "note"; readonly inert: true; readonly text: string; readonly tone: "muted" | "error" }
  );

export const connectionKey = (connectionId: string) => connectionId;
export const schemaKey = (connectionId: string, schema: string) => JSON.stringify([connectionId, schema]);
export const tableKey = (connectionId: string, table: { schema: string; name: string }) => JSON.stringify([connectionId, table.schema, table.name]);

interface ExplorerInput {
  readonly connections: readonly DatabaseConnection[];
  readonly schemas: Readonly<Record<string, SchemaState>>;
  readonly expanded: readonly string[];
  readonly search: string;
}

interface TableMatch {
  readonly table: SchemaTable;
  /** The columns the search found, or null when it is the table that matches. */
  readonly columns: readonly SchemaColumn[] | null;
}

function matchTables(tables: readonly SchemaTable[], search: string): TableMatch[] {
  if (!search) return tables.map((table) => ({ table, columns: null }));
  return tables.flatMap<TableMatch>((table) => {
    if (`${table.schema}.${table.name}`.toLowerCase().includes(search)) return [{ table, columns: null }];
    const columns = table.columns.filter(({ name }) => name.toLowerCase().includes(search));
    return columns.length > 0 ? [{ table, columns }] : [];
  });
}

class RowBuilder {
  readonly rows: ExplorerRow[] = [];
  readonly #input: ExplorerInput;
  readonly #expanded: ReadonlySet<string>;
  readonly #search: string;

  constructor(input: ExplorerInput) {
    this.#input = input;
    this.#expanded = new Set(input.expanded);
    this.#search = input.search.trim().toLowerCase();
  }

  build(): ExplorerRow[] {
    for (const connection of this.#input.connections) this.#connection(connection);
    return this.rows;
  }

  #connection(connection: DatabaseConnection): void {
    const state = this.#input.schemas[connection.id];
    const base = { connectionId: connection.id, depth: 0 };
    const open = this.#expanded.has(connectionKey(connection.id)) || (this.#search !== "" && state?.schema != null);
    this.rows.push({ ...base, key: connectionKey(connection.id), kind: "connection", connection, open, state });
    if (!open) return;
    const note = (text: string, tone: "muted" | "error") =>
      this.rows.push({ ...base, key: `${connection.id}:note`, depth: 1, kind: "note", inert: true, text, tone });
    if (state?.error) note(state.error, "error");
    if (!state?.schema) {
      if (state?.loading) note("Connecting…", "muted");
      return;
    }
    const matches = matchTables(state.schema.tables, this.#search);
    if (matches.length === 0) note(this.#search ? "Nothing matches" : "No tables yet", "muted");
    this.#schemas(connection.id, state.schema.schemas, matches);
  }

  /** With one schema its row would only be in the way. */
  #schemas(connectionId: string, schemas: readonly string[], matches: readonly TableMatch[]): void {
    if (schemas.length < 2) {
      this.#tables(connectionId, matches, 1);
      return;
    }
    const bySchema = Map.groupBy(matches, ({ table }) => table.schema);
    for (const name of schemas) {
      const found = bySchema.get(name) ?? [];
      if (this.#search && found.length === 0) continue;
      const key = schemaKey(connectionId, name);
      const open = this.#search !== "" || this.#expanded.has(key);
      this.rows.push({ key, depth: 1, connectionId, kind: "schema", name, open, tables: found.length });
      if (open) this.#tables(connectionId, found, 2);
    }
  }

  #tables(connectionId: string, matches: readonly TableMatch[], depth: number): void {
    for (const { table, columns } of matches) {
      const key = tableKey(connectionId, table);
      const open = columns !== null || this.#expanded.has(key);
      this.rows.push({ key, depth, connectionId, kind: "table", table, open });
      if (!open) continue;
      for (const column of columns ?? table.columns) {
        this.rows.push({ key: `${key}.${column.name}`, depth: depth + 1, connectionId, kind: "column", column, table });
      }
    }
  }
}

export function explorerRows(input: ExplorerInput): ExplorerRow[] {
  return new RowBuilder(input).build();
}
