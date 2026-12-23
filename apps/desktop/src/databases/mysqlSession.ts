/** The database panel's connection to MySQL or MariaDB. */
import type { Connection, FieldPacket, ResultSetHeader } from "mysql2";
import { Types } from "mysql2";

import { connectionFor, execute } from "./mysql.js";
import { type DatabaseSession, type OpenSession, type ResultColumn, RowBuffer, StatementError, type StatementOutcome, type TransactionState } from "./session.js";
import type { DatabaseConfig } from "./types.js";

/** The protocol's "this is bytes, not text" character set. */
const BINARY_CHARSET = 63;
/** Types that hold text or bytes; the character set says which. Numbers and dates carry the binary one too. */
const BYTE_TYPES: ReadonlySet<number> = new Set([
  Types.BIT, Types.TINY_BLOB, Types.MEDIUM_BLOB, Types.LONG_BLOB, Types.BLOB, Types.VAR_STRING, Types.STRING, Types.GEOMETRY,
]);
const IN_TRANSACTION = 0x0001;

interface MysqlField extends FieldPacket {
  readonly characterSet?: number;
  readonly columnType?: number;
}

const typeOf = (field: MysqlField) => field.columnType ?? field.type ?? -1;
const holdsBytes = (field: MysqlField) => field.characterSet === BINARY_CHARSET && BYTE_TYPES.has(typeOf(field));

/** Names as `CREATE TABLE` writes them; the protocol calls every text column a string or a blob. */
function typeName(field: MysqlField): string {
  const name = String((Types as unknown as Record<number, string>)[typeOf(field)] ?? "");
  if (holdsBytes(field)) return typeOf(field) === Types.BIT ? "bit" : "binary";
  if (/BLOB|STRING|VARCHAR/.test(name)) return "text";
  return ({ LONG: "int", LONGLONG: "bigint", SHORT: "smallint", TINY: "tinyint", INT24: "mediumint", NEWDECIMAL: "decimal" } as Record<string, string>)[name] ?? name.toLowerCase();
}

interface ServerError extends Error {
  readonly sqlMessage?: string;
}

function statementError(error: ServerError): StatementError {
  const message = error.sqlMessage ?? error.message;
  const line = /at line (\d+)$/.exec(message);
  return new StatementError(message, null, line ? Number(line[1]) : null);
}

/** A statement's answers: a `CALL` can bring several tables of rows. */
class Outcomes {
  readonly #maxRows: number;
  readonly #tables: { fields: MysqlField[]; buffer: RowBuffer }[] = [];
  #header: ResultSetHeader | null = null;

  constructor(maxRows: number) {
    this.#maxRows = maxRows;
  }

  startTable(fields: MysqlField[]): void {
    this.#tables.push({ fields, buffer: new RowBuffer(this.#maxRows) });
  }

  /** A row of the current table, as the server's bytes; or the header of a statement without rows. */
  add(row: (Buffer | null)[] | ResultSetHeader): void {
    if (!Array.isArray(row)) {
      this.#header = row;
      return;
    }
    const table = this.#tables.at(-1);
    table?.buffer.add(row.map((cell, index) => cellText(cell, table.fields[index]!)));
  }

  list(statement: string): StatementOutcome[] {
    if (this.#tables.length > 0) return this.#tables.map(tableOutcome);
    const command = /^\s*(\w+)/.exec(statement)?.[1]?.toUpperCase() ?? "";
    const counts = /^(INSERT|UPDATE|DELETE|REPLACE|LOAD|CALL)$/.test(command);
    return [{ kind: "done", command, affected: counts ? (this.#header?.affectedRows ?? null) : null }];
  }
}

function cellText(cell: Buffer | null, field: MysqlField): string | null {
  if (cell === null) return null;
  return holdsBytes(field) ? `0x${cell.toString("hex")}` : cell.toString("utf8");
}

function tableOutcome({ fields, buffer }: { fields: MysqlField[]; buffer: RowBuffer }): StatementOutcome {
  const columns: ResultColumn[] = fields.map((field) => ({ name: field.name, type: typeName(field) }));
  return { kind: "rows", columns, rows: buffer.rows, more: buffer.more };
}

class MysqlSession implements DatabaseSession {
  readonly #connection: Connection;
  readonly #config: DatabaseConfig;
  #limit: number | null = null;
  closed = false;

  constructor(connection: Connection, config: DatabaseConfig) {
    this.#connection = connection;
    this.#config = config;
    connection.on("error", () => (this.closed = true));
    connection.on("end", () => (this.closed = true));
  }

  async run(statement: string, params: readonly (string | null)[], maxRows: number): Promise<StatementOutcome[]> {
    await this.#limitSelects(maxRows + 1);
    return new Promise((resolve, reject) => {
      const outcomes = new Outcomes(maxRows);
      this.#connection
        // `buffer()`: the bytes as sent, before the driver makes a number or a date of them.
        .query({ sql: statement, values: [...params], typeCast: (field) => field.buffer() })
        .on("error", (error) => reject(statementError(error)))
        .on("fields", (fields: FieldPacket[] | undefined) => fields && outcomes.startTable(fields as MysqlField[]))
        .on("result", (row) => outcomes.add(row as unknown as (Buffer | null)[] | ResultSetHeader))
        .on("end", () => resolve(outcomes.list(statement)));
    });
  }

  /**
   * MySQL sends every row whether or not anyone reads them, so the server is
   * told where to stop. A `LIMIT` in the statement still wins; its rows past
   * ours are dropped as they arrive.
   */
  async #limitSelects(rows: number): Promise<void> {
    if (this.#limit === rows) return;
    await execute(this.#connection, `SET SESSION sql_select_limit = ${Math.floor(rows)}`);
    this.#limit = rows;
  }

  transaction(): Promise<TransactionState> {
    return new Promise((resolve) => {
      // The cheapest statement whose answer carries the connection's status.
      this.#connection.query("DO 0", (error, result) => {
        if (error) {
          // Fails only when the connection went with the last statement.
          this.closed = true;
          return resolve("none");
        }
        const status = (result as ResultSetHeader & { serverStatus?: number }).serverStatus ?? 0;
        return resolve(status & IN_TRANSACTION ? "open" : "none");
      });
    });
  }

  takeNotices(): string[] {
    return [];
  }

  async cancel(): Promise<void> {
    // The busy connection can't hear us; another one asks the server.
    const helper = connectionFor(this.#config);
    helper.on("error", () => undefined);
    try {
      await execute(helper, `KILL QUERY ${this.#connection.threadId}`);
    } finally {
      helper.destroy();
    }
  }

  close(): void {
    this.closed = true;
    this.#connection.destroy();
  }
}

export const openMysqlSession: OpenSession = (config) =>
  new Promise((resolve, reject) => {
    const connection = connectionFor(config);
    const session = new MysqlSession(connection, config);
    connection.connect((error) => (error ? reject(error) : resolve(session)));
  });
