/** The database panel's connection to Postgres or Redshift. */
import { type Client, types } from "pg";
import Cursor from "pg-cursor";

import { clientFor } from "./postgres.js";
import { type DatabaseSession, type OpenSession, RowBuffer, StatementError, type StatementOutcome, type TransactionState } from "./session.js";
import type { DatabaseConfig } from "./types.js";

/** Rows asked for at a time, so a result too large to keep is noticed before it has all arrived. */
const FETCH_ROWS = 500;
const BOOL_OID = 16;

const TYPE_NAMES: ReadonlyMap<number, string> = new Map(
  Object.entries(types.builtins).map(([name, oid]) => [Number(oid), name.toLowerCase()]),
);

const boolText = (value: string) => (value === "t" ? "true" : "false");
const asText = {
  getTypeParser: ((oid: number) => (oid === BOOL_OID ? boolText : (value: string) => value)) as typeof types.getTypeParser,
};

interface PgResult {
  readonly fields: readonly { readonly name: string; readonly dataTypeID: number }[];
  readonly command: string | null;
  readonly rowCount: number | null;
}

/** node-postgres' error fields; `position` counts characters from 1. */
interface PgError extends Error {
  readonly position?: string;
  readonly detail?: string;
  readonly hint?: string;
}

function statementError(error: PgError): StatementError {
  const message = error.detail ? `${error.message}\n${error.detail}` : error.message;
  return new StatementError(message, error.position ? Number(error.position) - 1 : null, null, error.hint ?? null);
}

function readBatch(cursor: Cursor<(string | null)[]>, count: number): Promise<{ rows: (string | null)[][]; result: PgResult }> {
  return new Promise((resolve, reject) => {
    cursor.read(count, (error, rows, result) => (error ? reject(error) : resolve({ rows, result: result as unknown as PgResult })));
  });
}

/** Statements that count rows; for the others a count of 0 means nothing. */
const COUNTS_ROWS = /^(INSERT|UPDATE|DELETE|MERGE|COPY)$/;

function doneOutcome({ command, rowCount }: PgResult): StatementOutcome {
  const name = command ?? "";
  return { kind: "done", command: name, affected: COUNTS_ROWS.test(name) ? rowCount : null };
}

class PostgresSession implements DatabaseSession {
  readonly #client: Client;
  readonly #config: DatabaseConfig;
  readonly #notices: string[] = [];
  /** The last statement failed, and the server's status after it may not have arrived. */
  #refused = false;
  closed = false;

  constructor(client: Client, config: DatabaseConfig) {
    this.#client = client;
    this.#config = config;
    client.on("error", () => (this.closed = true));
    client.on("end", () => (this.closed = true));
    client.on("notice", ({ message }) => message && this.#notices.push(message));
  }

  async run(statement: string, params: readonly (string | null)[], maxRows: number): Promise<StatementOutcome[]> {
    if (/^\s*copy\b[^;]*\b(stdin|stdout)\b/i.test(statement)) {
      throw new StatementError("COPY to or from this computer isn't supported here. Use psql for it.");
    }
    const cursor = this.#client.query(new Cursor<(string | null)[]>(statement, params as string[], { rowMode: "array", types: asText }));
    try {
      const outcome = await this.#read(cursor, maxRows);
      // Also what commits the statement when some of its rows were left unread.
      await cursor.close();
      return [outcome];
    } catch (error) {
      this.#refused = true;
      throw statementError(error as PgError);
    }
  }

  async #read(cursor: Cursor<(string | null)[]>, maxRows: number): Promise<StatementOutcome> {
    const buffer = new RowBuffer(maxRows);
    for (;;) {
      const count = Math.min(FETCH_ROWS, maxRows + 1 - buffer.rows.length);
      const { rows, result } = await readBatch(cursor, count);
      if (result.fields.length === 0) return doneOutcome(result);
      const kept = rows.every((row) => buffer.add(row));
      if (!kept || rows.length < count) {
        const columns = result.fields.map(({ name, dataTypeID }) => ({ name, type: TYPE_NAMES.get(dataTypeID) ?? "" }));
        return { kind: "rows", columns, rows: buffer.rows, more: buffer.more };
      }
    }
  }

  async transaction(): Promise<TransactionState> {
    if (this.#refused) {
      // Fails only when the connection went with the statement.
      await this.#client.query("").catch(() => (this.closed = true));
      this.#refused = false;
    }
    if (this.closed) return "none";
    const status = this.#client.getTransactionStatus();
    if (status === "E") return "failed";
    return status === "T" ? "open" : "none";
  }

  takeNotices(): string[] {
    return this.#notices.splice(0);
  }

  async cancel(): Promise<void> {
    // The busy connection can't hear us; another one asks the server.
    const helper = clientFor(this.#config);
    helper.on("error", () => undefined);
    try {
      await helper.connect();
      await helper.query("SELECT pg_cancel_backend($1)", [(this.#client as unknown as { processID: number }).processID]);
    } finally {
      void helper.end().catch(() => undefined);
    }
  }

  close(): void {
    this.closed = true;
    void this.#client.end().catch(() => undefined);
  }
}

export const openPostgresSession: OpenSession = async (config) => {
  const client = clientFor(config);
  const session = new PostgresSession(client, config);
  await client.connect();
  return session;
};
