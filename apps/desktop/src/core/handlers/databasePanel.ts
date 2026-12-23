/**
 * The database panel: running what the person wrote, reading a schema and
 * saving a grid's edits. Whatever the login may do, these may do, so none of
 * it is ever offered to an agent; agents read through `Databases` instead.
 */
import { applyEdits, describeEdit, type EditTarget, type RowEdit } from "../../databases/edits.js";
import { schemaReader } from "../../databases/schema.js";
import { type DatabaseSession, StatementError, type StatementOutcome, type TransactionState } from "../../databases/session.js";
import type { DatabaseSessions } from "../../databases/sessions.js";
import { type HandlerTable, type Params, requireString } from "./table.js";

const DEFAULT_MAX_ROWS = 500;
const MAX_ROWS = 100_000;

type StatementAnswer = (StatementOutcome | FailedStatement) & {
  /** Which of the statements sent this answers. */
  readonly statement: number;
  readonly durationMs: number;
};

interface FailedStatement {
  readonly kind: "error";
  readonly message: string;
  readonly position: number | null;
  readonly line: number | null;
  readonly hint: string | null;
}

interface RunAnswer {
  readonly results: readonly StatementAnswer[];
  readonly notices: readonly string[];
  readonly transaction: TransactionState;
}

function failed(error: unknown): FailedStatement {
  const { message, position, line, hint } = error instanceof StatementError ? error : new StatementError(error instanceof Error ? error.message : String(error));
  return { kind: "error", message, position, line, hint };
}

/** Runs the statements in order, up to the first one refused. */
async function runStatements(session: DatabaseSession, statements: readonly string[], maxRows: number): Promise<RunAnswer> {
  const results: StatementAnswer[] = [];
  for (const [statement, text] of statements.entries()) {
    const started = performance.now();
    const outcomes = await session.run(text, [], maxRows).catch((error: unknown) => [failed(error)]);
    const durationMs = Math.round(performance.now() - started);
    results.push(...outcomes.map((outcome) => ({ ...outcome, statement, durationMs })));
    if (outcomes.some(({ kind }) => kind === "error")) break;
  }
  const transaction = session.closed ? "none" : await session.transaction();
  return { results, notices: session.takeNotices(), transaction };
}

function statementsOf(params: Params): string[] {
  const { statements } = params;
  if (!Array.isArray(statements) || !statements.every((entry) => typeof entry === "string")) throw new Error("statements is required");
  return statements;
}

function maxRowsOf({ maxRows }: Params): number {
  return typeof maxRows === "number" && maxRows >= 1 ? Math.min(Math.floor(maxRows), MAX_ROWS) : DEFAULT_MAX_ROWS;
}

function targetOf(params: Params): EditTarget {
  const binary = Array.isArray(params["binary"]) ? params["binary"].map(String) : [];
  return { schema: requireString(params, "schema"), table: requireString(params, "table"), binary };
}

function editsOf({ edits }: Params): RowEdit[] {
  if (!Array.isArray(edits) || edits.length === 0) throw new Error("edits is required");
  return edits as RowEdit[];
}

export function databasePanelHandlers(sessions: DatabaseSessions): HandlerTable {
  const idsOf = (params: Params) => [requireString(params, "sessionId"), requireString(params, "connectionId")] as const;
  return {
    "database.run": (params) => {
      const statements = statementsOf(params);
      return sessions.use(...idsOf(params), async (session, type) => {
        // Manual commit: the first statement opens the transaction the person will end.
        if (params["manualCommit"] === true && (await session.transaction()) === "none") {
          await session.run(type === "mysql" ? "START TRANSACTION" : "BEGIN", [], 1);
        }
        return runStatements(session, statements, maxRowsOf(params));
      });
    },
    "database.cancel": async (params) => {
      await sessions.cancel(requireString(params, "sessionId"));
      return { ok: true };
    },
    "database.close": (params) => {
      sessions.close(requireString(params, "sessionId"));
      return { ok: true };
    },
    "database.schema": (params) =>
      sessions.use(...idsOf(params), async (session, type) => (await schemaReader(type)).read(session)),
    "database.indexes": (params) =>
      sessions.use(...idsOf(params), async (session, type) =>
        (await schemaReader(type)).indexes(session, requireString(params, "schema"), requireString(params, "table")),
      ),
    "database.edit": (params) => {
      const [target, edits] = [targetOf(params), editsOf(params)];
      return sessions.use(...idsOf(params), async (session, type) => {
        await applyEdits(session, type, target, edits);
        return { ok: true };
      });
    },
    "database.describeEdits": (params) =>
      sessions.use(...idsOf(params), async (_session, type) => editsOf(params).map((edit) => describeEdit(type, targetOf(params), edit))),
  };
}
