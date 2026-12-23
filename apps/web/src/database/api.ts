/**
 * The database panel's calls into oren core (`database.*`,
 * apps/desktop/src/core/handlers/databasePanel.ts). Unlike an agent's `sql`
 * tool these may do whatever the connection's login may.
 */
import { loopCall } from "~/loop/transport";

/** A value as the database wrote it, or null for NULL. */
export type Cell = string | null;

export interface ResultColumn {
  readonly name: string;
  /** The database's name for the type, or "" when it has none. */
  readonly type: string;
}

export interface RowsResult {
  readonly kind: "rows";
  readonly columns: readonly ResultColumn[];
  readonly rows: readonly (readonly Cell[])[];
  /** There were more rows than were asked for. */
  readonly more: boolean;
}

export interface DoneResult {
  readonly kind: "done";
  readonly command: string;
  readonly affected: number | null;
}

export interface ErrorResult {
  readonly kind: "error";
  readonly message: string;
  /** Characters into the statement, from 0. */
  readonly position: number | null;
  /** From 1; what MySQL says instead. */
  readonly line: number | null;
  readonly hint: string | null;
}

export type StatementResult = (RowsResult | DoneResult | ErrorResult) & {
  /** Which of the statements sent this answers. */
  readonly statement: number;
  readonly durationMs: number;
};

/** `failed`: Postgres takes nothing but a rollback after an error in a transaction. */
export type TransactionState = "none" | "open" | "failed";

export interface RunAnswer {
  readonly results: readonly StatementResult[];
  readonly notices: readonly string[];
  readonly transaction: TransactionState;
}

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
  readonly kind: "table" | "view" | "materialized view" | "foreign table";
  /** The database's estimate, or null when it has none. */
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
  readonly definition: string;
}

export type RowValues = Readonly<Record<string, Cell>>;

export type RowEdit =
  | { readonly kind: "update"; readonly key: RowValues; readonly values: RowValues }
  | { readonly kind: "insert"; readonly values: RowValues }
  | { readonly kind: "delete"; readonly key: RowValues };

/** Which connection to work on. Query tabs each have their own; the rest share `browseSession`. */
export interface SessionRef {
  readonly sessionId: string;
  readonly connectionId: string;
}

/** The connection the explorer and the table tabs share. */
export function browseSession(connectionId: string): SessionRef {
  return { sessionId: `browse:${connectionId}`, connectionId };
}

interface EditTarget {
  readonly schema: string;
  readonly table: string;
  /** Columns whose cells are bytes written as `0x…`. */
  readonly binary: readonly string[];
}

export const databaseApi = {
  run: (session: SessionRef, statements: readonly string[], options: { maxRows?: number; manualCommit?: boolean } = {}) =>
    loopCall<RunAnswer>("database.run", { ...session, statements, ...options }),
  cancel: (sessionId: string) => loopCall("database.cancel", { sessionId }),
  /** Closes the session's connection; what wasn't committed is rolled back. */
  close: (sessionId: string) => loopCall("database.close", { sessionId }),
  schema: (session: SessionRef) => loopCall<DatabaseSchema>("database.schema", { ...session }),
  indexes: (session: SessionRef, schema: string, table: string) =>
    loopCall<readonly TableIndex[]>("database.indexes", { ...session, schema, table }),
  /** Saves every edit, or none of them. */
  edit: (session: SessionRef, target: EditTarget, edits: readonly RowEdit[]) =>
    loopCall("database.edit", { ...session, ...target, edits }),
  /** The statements `edit` would run, to read. */
  describeEdits: (session: SessionRef, target: EditTarget, edits: readonly RowEdit[]) =>
    loopCall<readonly string[]>("database.describeEdits", { ...session, ...target, edits }),
};

export function errorText(cause: unknown): string {
  return (cause instanceof Error ? cause.message : String(cause)).replace(/^Error: /, "");
}
