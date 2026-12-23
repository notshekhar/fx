/** A SQLite file, open in a process of its own (sqliteWorker.ts). */
import { fork, type ChildProcess } from "node:child_process";

import { withDeadline } from "./deadline.js";
import { type DatabaseSession, type OpenSession, StatementError, type StatementOutcome, type TransactionState } from "./session.js";
import { existingSqliteFile } from "./sqliteFile.js";
import type { SqliteOpen, SqliteReply, SqliteRequest } from "./sqliteWorker.js";
import type { RunQuery } from "./types.js";

type Ask = SqliteRequest extends infer Request ? (Request extends SqliteRequest ? Omit<Request, "id"> : never) : never;

interface Waiting {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
}

/** Where the word SQLite complains about is, when the statement has it only once. */
function positionOf(message: string, statement: string): number | null {
  const word = /near "(.+)": syntax error$/.exec(message)?.[1] ?? /^no such (?:column|table|function): (.+)$/.exec(message)?.[1];
  if (!word) return null;
  const at = statement.indexOf(word);
  return at >= 0 && statement.indexOf(word, at + 1) < 0 ? at : null;
}

class SqliteSession implements DatabaseSession {
  readonly #child: ChildProcess;
  readonly #waiting = new Map<number, Waiting>();
  #lastId = 0;
  #gone = "SQLite stopped unexpectedly.";
  closed = false;

  constructor(worker: string) {
    this.#child = fork(worker, [], { stdio: ["ignore", "ignore", "ignore", "ipc"] });
    this.#child.on("message", (reply: SqliteReply) => this.#settle(reply));
    this.#child.on("error", () => this.#end());
    this.#child.on("exit", () => this.#end());
  }

  open(file: SqliteOpen): Promise<unknown> {
    return this.#ask({ kind: "open", ...file });
  }

  async run(statement: string, params: readonly (string | null)[], maxRows: number): Promise<StatementOutcome[]> {
    try {
      return (await this.#ask({ kind: "run", statement, params, maxRows })) as StatementOutcome[];
    } catch (error) {
      const { message } = error as Error;
      throw new StatementError(message, positionOf(message, statement));
    }
  }

  async transaction(): Promise<TransactionState> {
    return this.closed ? "none" : ((await this.#ask({ kind: "transaction" })) as TransactionState);
  }

  takeNotices(): string[] {
    return [];
  }

  /** Ends the process: nothing else stops a statement. The next one opens the file again. */
  async cancel(): Promise<void> {
    if (this.#waiting.size === 0) return;
    this.#stop("Stopped. What wasn't committed is undone.");
  }

  close(): void {
    if (this.closed) return;
    if (this.#waiting.size > 0) return this.#stop("The connection was closed.");
    this.closed = true;
    if (this.#child.connected) this.#child.disconnect();
  }

  #stop(why: string): void {
    this.#gone = why;
    this.#child.kill("SIGKILL");
    this.#end();
  }

  #ask(ask: Ask): Promise<unknown> {
    if (this.closed) return Promise.reject(new Error(this.#gone));
    const id = ++this.#lastId;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#child.send({ ...ask, id });
    });
  }

  #settle(reply: SqliteReply): void {
    const waiting = this.#waiting.get(reply.id);
    this.#waiting.delete(reply.id);
    if ("error" in reply) waiting?.reject(new Error(reply.error));
    else waiting?.resolve(reply.value);
  }

  #end(): void {
    this.closed = true;
    for (const { reject } of this.#waiting.values()) reject(new Error(this.#gone));
    this.#waiting.clear();
  }
}

async function openFile(worker: string, file: SqliteOpen): Promise<SqliteSession> {
  existingSqliteFile(file.path);
  const session = new SqliteSession(worker);
  try {
    await session.open(file);
    return session;
  } catch (error) {
    session.close();
    throw error;
  }
}

/** `worker`: sqliteWorker.ts, as the app's build or a test has it. */
export function sqliteOpener(worker: string): OpenSession {
  return ({ database }, { forAgent = false } = {}) => openFile(worker, { path: database, readOnly: false, confined: forAgent });
}

/** An agent's read: the file itself is open read-only, whatever the query says. */
export function sqliteReader(worker: string): RunQuery {
  return async ({ database }, query, { maxRows, timeoutMs }) => {
    const session = await openFile(worker, { path: database, readOnly: true, confined: true });
    try {
      const [outcome] = await withDeadline(session.run(query, [], maxRows), timeoutMs, () => session.close());
      return outcome?.kind === "rows" ? { columns: outcome.columns.map(({ name }) => name), rows: outcome.rows, more: outcome.more } : { columns: [], rows: [], more: false };
    } finally {
      session.close();
    }
  };
}
