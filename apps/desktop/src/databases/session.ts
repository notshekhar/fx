/**
 * One open connection of the person's database panel. Unlike an agent's query
 * (index.ts) it may do whatever the login may: nothing here is read-only.
 */
import type { DatabaseConfig } from "./types.js";

export interface ResultColumn {
  readonly name: string;
  /** The database's own name for the type (`int4`, `VARCHAR`), or "" when it has none. */
  readonly type: string;
}

/** What one statement answered with. */
export type StatementOutcome =
  | {
      readonly kind: "rows";
      readonly columns: readonly ResultColumn[];
      /** Cells are the text the database wrote, never parsed: nothing gets rounded or moved to another time zone. */
      readonly rows: readonly (readonly (string | null)[])[];
      /** There were more rows than were asked for. */
      readonly more: boolean;
    }
  | {
      readonly kind: "done";
      /** `INSERT`, `CREATE TABLE`; "" when the database doesn't say. */
      readonly command: string;
      /** Rows changed, or null for a statement that changes none (DDL, `SET`). */
      readonly affected: number | null;
    };

/** `failed`: Postgres refuses everything but a rollback after an error in a transaction. */
export type TransactionState = "none" | "open" | "failed";

/** A statement the database refused, with where in it when it says. */
export class StatementError extends Error {
  constructor(
    message: string,
    /** Characters into the statement, from 0. */
    readonly position: number | null = null,
    /** From 1; what MySQL says instead of a position. */
    readonly line: number | null = null,
    readonly hint: string | null = null,
  ) {
    super(message);
  }
}

export interface DatabaseSession {
  /** Runs one statement. Rejects with a `StatementError` when the database refuses it. */
  run(statement: string, params: readonly (string | null)[], maxRows: number): Promise<StatementOutcome[]>;
  /** Where the connection's transaction stands, as the last statement left it. */
  transaction(): Promise<TransactionState>;
  /** What the server said on the side since the last call (`RAISE NOTICE`). */
  takeNotices(): string[];
  /** Stops the statement that is running; the connection stays. */
  cancel(): Promise<void>;
  close(): void;
  /** The connection is gone: closed here, or cut by the server. */
  readonly closed: boolean;
}

export interface SessionOptions {
  /** An agent's connection: SQLite then keeps it to its one file. */
  readonly forAgent?: boolean;
}

export type OpenSession = (config: DatabaseConfig, options?: SessionOptions) => Promise<DatabaseSession>;

/** Most text one result may bring, whatever the row limit: a few hundred rows of documents can be gigabytes. */
export const MAX_RESULT_CHARS = 50_000_000;

/** Collects rows until there are enough of them, or too much text. */
export class RowBuffer {
  readonly rows: (string | null)[][] = [];
  more = false;
  #chars = 0;

  constructor(readonly maxRows: number) {}

  /** False once full: the row was not kept. */
  add(row: (string | null)[]): boolean {
    if (this.rows.length >= this.maxRows || this.#chars >= MAX_RESULT_CHARS) {
      this.more = true;
      return false;
    }
    for (const cell of row) this.#chars += cell?.length ?? 0;
    this.rows.push(row);
    return true;
  }
}
