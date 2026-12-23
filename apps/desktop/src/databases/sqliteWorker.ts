/**
 * The process that holds one SQLite file open (sqliteSession.ts starts it).
 *
 * `node:sqlite` blocks its thread until a statement is done, and has no way to
 * stop one. In a process of its own a slow query freezes nothing, and ending
 * the process stops it; SQLite undoes what wasn't committed at the next open.
 */
import { DatabaseSync, constants } from "node:sqlite";

import { RowBuffer, type StatementOutcome, type TransactionState } from "./session.js";

/** How long a statement waits for another program to finish writing. */
const BUSY_TIMEOUT_MS = 5_000;

export interface SqliteOpen {
  readonly path: string;
  readonly readOnly: boolean;
  /** Kept to this one file: no `ATTACH`, no `VACUUM INTO`. */
  readonly confined: boolean;
}

export type SqliteRequest = { readonly id: number } & (
  | ({ readonly kind: "open" } & SqliteOpen)
  | { readonly kind: "run"; readonly statement: string; readonly params: readonly (string | null)[]; readonly maxRows: number }
  | { readonly kind: "transaction" }
);

export type SqliteReply = { readonly id: number } & ({ readonly value: unknown } | { readonly error: string });

let db: DatabaseSync | undefined;

function opened(): DatabaseSync {
  if (!db) throw new Error("The database isn't open.");
  return db;
}

function open({ path, readOnly, confined }: SqliteOpen): void {
  db = new DatabaseSync(path, { readOnly, timeout: BUSY_TIMEOUT_MS });
  // SQLite looks inside the file only when asked; this fails on one that isn't a database.
  db.prepare("PRAGMA schema_version").get();
  if (!confined) return;
  // `VACUUM INTO` attaches the file it writes; a plain `VACUUM` attaches one without a name.
  db.setAuthorizer((action, file) => (action === constants.SQLITE_ATTACH && file !== "" ? constants.SQLITE_DENY : constants.SQLITE_OK));
}

/** The cell as SQLite's own shell writes it, but bytes as `0x…`, like MySQL's here. */
function cellText(value: unknown): string | null {
  if (value === null) return null;
  if (value instanceof Uint8Array) return `0x${Buffer.from(value).toString("hex")}`;
  // Whole numbers come as bigint, so a whole `number` is a REAL.
  if (typeof value === "number" && Number.isInteger(value) && Math.abs(value) < 1e15) return value.toFixed(1);
  return String(value);
}

function run(statement: string, params: readonly (string | null)[], maxRows: number): StatementOutcome[] {
  const prepared = opened().prepare(statement);
  assertAllRead(statement, prepared.sourceSQL);
  const columns = prepared.columns().map(({ name, type }) => ({ name, type: type ?? "" }));
  if (columns.length === 0) {
    const { changes } = prepared.run(...params);
    const command = /^\s*(\w+)/.exec(prepared.sourceSQL)?.[1]?.toUpperCase() ?? "";
    // Other statements leave the count of the last write standing.
    return [{ kind: "done", command, affected: /^(INSERT|UPDATE|DELETE|REPLACE|WITH)$/.test(command) ? Number(changes) : null }];
  }
  prepared.setReadBigInts(true);
  prepared.setReturnArrays(true);
  const buffer = new RowBuffer(maxRows);
  for (const row of prepared.iterate(...params) as Iterable<unknown>) if (!buffer.add((row as unknown[]).map(cellText))) break;
  return [{ kind: "rows", columns, rows: buffer.rows, more: buffer.more }];
}

/** SQLite reads one statement and says nothing about the rest, which would look like it ran. */
function assertAllRead(sent: string, read: string): void {
  const rest = sent.slice(sent.indexOf(read) + read.length).replace(/\/\*[\s\S]*?(?:\*\/|$)|--[^\n]*|[;\s]/g, "");
  if (rest !== "") throw new Error("Send one statement at a time.");
}

function answer(request: SqliteRequest): unknown {
  if (request.kind === "open") return open(request);
  if (request.kind === "run") return run(request.statement, request.params, request.maxRows);
  return (opened().isTransaction ? "open" : "none") satisfies TransactionState;
}

process.on("message", (request: SqliteRequest) => {
  let reply: SqliteReply;
  try {
    reply = { id: request.id, value: answer(request) ?? null };
  } catch (error) {
    reply = { id: request.id, error: error instanceof Error ? error.message : String(error) };
  }
  process.send!(reply);
});
// Closed by oren, or oren is gone.
process.on("disconnect", () => {
  db?.close();
  process.exit();
});
