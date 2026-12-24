/**
 * Running what a query tab holds, and what came back. Kept outside the panel
 * so looking at another tab, or another thread, doesn't lose a result.
 */
import { create } from "zustand";

import { errorText } from "~/lib/errorText";
import type { DatabaseType } from "~/loop/databases";

import { databaseApi, type SessionRef, type StatementResult, type TransactionState } from "./api";
import { refreshSchema } from "./schemaStore";
import { changesSchema, type SqlStatement } from "./sqlStatements";
import { useDatabaseWorkspace } from "./workspaceStore";

export const ROW_LIMITS = [100, 500, 1000, 5000, 20_000] as const;

export interface QueryRun {
  readonly running: boolean;
  readonly startedAt: number;
  /** What was run last, which the results' numbers point into. */
  readonly statements: readonly SqlStatement[];
  readonly results: readonly StatementResult[];
  readonly activeResult: number;
  readonly notices: readonly string[];
  /** The run never reached the database. */
  readonly failure: string | null;
  readonly transaction: TransactionState;
  readonly manualCommit: boolean;
  readonly maxRows: number;
}

const IDLE: QueryRun = {
  running: false,
  startedAt: 0,
  statements: [],
  results: [],
  activeResult: 0,
  notices: [],
  failure: null,
  transaction: "none",
  manualCommit: false,
  maxRows: 500,
};

const useQueryRuns = create<{ byTab: Readonly<Record<string, QueryRun>> }>()(() => ({ byTab: {} }));

export const queryRunOf = (tabId: string): QueryRun => useQueryRuns.getState().byTab[tabId] ?? IDLE;
export const useQueryRun = (tabId: string): QueryRun => useQueryRuns((state) => state.byTab[tabId] ?? IDLE);

/** Tabs a database is working for right now. */
export const useRunningTabs = (): Readonly<Record<string, QueryRun>> => useQueryRuns((state) => state.byTab);

export function changeRun(tabId: string, change: Partial<QueryRun>): void {
  useQueryRuns.setState(({ byTab }) => ({ byTab: { ...byTab, [tabId]: { ...(byTab[tabId] ?? IDLE), ...change } } }));
}

/** The result to look at first: what went wrong, else the last rows, else the last of them. */
export function resultToShow(results: readonly StatementResult[]): number {
  const failed = results.findIndex(({ kind }) => kind === "error");
  if (failed >= 0) return failed;
  const rows = results.findLastIndex(({ kind }) => kind === "rows");
  return Math.max(0, rows >= 0 ? rows : results.length - 1);
}

export async function runStatements(session: SessionRef, type: DatabaseType, statements: readonly SqlStatement[]): Promise<void> {
  const { sessionId: tabId, connectionId } = session;
  const { running, manualCommit, maxRows } = queryRunOf(tabId);
  if (running || statements.length === 0) return;
  changeRun(tabId, { running: true, startedAt: Date.now(), failure: null });
  useDatabaseWorkspace.getState().remember(connectionId, statements.map(({ text }) => text).join(";\n\n"));
  try {
    const answer = await databaseApi.run(session, statements.map(({ text }) => text), { manualCommit, maxRows });
    changeRun(tabId, { ...answer, running: false, statements, activeResult: resultToShow(answer.results) });
    const changed = answer.results.some(({ kind, statement }) => kind === "done" && changesSchema(statements[statement]!.text, type));
    if (changed) void refreshSchema(connectionId);
  } catch (cause) {
    changeRun(tabId, { running: false, statements, results: [], notices: [], failure: errorText(cause), transaction: "none" });
  }
}

/** Ends the tab's transaction; the results on screen stay. */
export async function endTransaction(session: SessionRef, how: "COMMIT" | "ROLLBACK"): Promise<void> {
  const { results, transaction } = await databaseApi.run(session, [how]);
  changeRun(session.sessionId, { transaction });
  const [result] = results;
  if (result?.kind === "error") throw new Error(result.message);
}

/** The tab closed, or moved to another database: its connection goes, and what it hadn't committed. */
export function forgetRun(tabId: string): void {
  useQueryRuns.setState(({ byTab }) => {
    const { [tabId]: _forgotten, ...rest } = byTab;
    return { byTab: rest };
  });
  void databaseApi.close(tabId).catch(() => undefined);
}
