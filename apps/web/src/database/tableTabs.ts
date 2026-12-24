/** The rows a table tab shows and the changes made to them, kept while another tab is on screen. */
import { create } from "zustand";

import { errorText } from "~/lib/errorText";
import type { DatabaseType } from "~/loop/databases";

import { browseSession, type Cell, databaseApi, type ResultColumn, type RowEdit, type RowsResult, type SchemaTable } from "./api";
import { NO_EDITS, rowEditsOf, type TableEdits } from "./tableEdits";
import { countQuery, FIRST_PAGE, PAGE_ROWS, pageQuery, type TableView } from "./tableQuery";

export interface TablePage {
  readonly columns: readonly ResultColumn[];
  readonly rows: readonly (readonly Cell[])[];
  readonly hasNext: boolean;
  readonly durationMs: number;
}

export interface TableTabState {
  readonly view: TableView;
  readonly page: TablePage | null;
  readonly loading: boolean;
  readonly saving: boolean;
  readonly error: string | null;
  /** How many rows the filter matches, once counted. */
  readonly total: number | null;
  readonly edits: TableEdits;
}

const NEW: TableTabState = { view: FIRST_PAGE, page: null, loading: false, saving: false, error: null, total: null, edits: NO_EDITS };

/** What a table tab works on. */
export interface TableSource {
  readonly tabId: string;
  readonly connectionId: string;
  readonly type: DatabaseType;
  readonly table: SchemaTable;
}

const useTableTabs = create<{ byTab: Readonly<Record<string, TableTabState>> }>()(() => ({ byTab: {} }));

export const tableTabOf = (tabId: string): TableTabState => useTableTabs.getState().byTab[tabId] ?? NEW;
export const useTableTab = (tabId: string): TableTabState => useTableTabs((state) => state.byTab[tabId] ?? NEW);

export function changeTableTab(tabId: string, change: Partial<TableTabState>): void {
  useTableTabs.setState(({ byTab }) => ({ byTab: { ...byTab, [tabId]: { ...(byTab[tabId] ?? NEW), ...change } } }));
}

/** Lets go of the rows of every table tab that isn't open any more. */
export function keepTableTabs(tabIds: readonly string[]): void {
  useTableTabs.setState(({ byTab }) => {
    const open = Object.entries(byTab).filter(([tabId]) => tabIds.includes(tabId));
    return open.length === Object.keys(byTab).length ? {} : { byTab: Object.fromEntries(open) };
  });
}

/** Runs one query on the shared connection and gives its rows, or throws what the database said. */
async function rowsOf(connectionId: string, query: string, maxRows: number): Promise<RowsResult & { durationMs: number }> {
  const { results } = await databaseApi.run(browseSession(connectionId), [query], { maxRows });
  const [result] = results;
  if (result?.kind === "error") throw new Error(result.message);
  if (result?.kind !== "rows") throw new Error("The database answered without rows.");
  return result;
}

/** Reads the page `view` describes. Edits belong to the page they were made on, so they go. */
export async function loadTable({ tabId, connectionId, type, table }: TableSource, view: TableView): Promise<void> {
  const { view: before, total } = tableTabOf(tabId);
  changeTableTab(tabId, { view, loading: true, error: null, edits: NO_EDITS, total: before.where === view.where ? total : null });
  // A slower answer to an older question must not replace a newer one.
  const isCurrent = () => tableTabOf(tabId).view === view;
  try {
    const { columns, rows, durationMs } = await rowsOf(connectionId, pageQuery(type, table, view), PAGE_ROWS + 1);
    if (!isCurrent()) return;
    const page = { columns, rows: rows.slice(0, PAGE_ROWS), hasNext: rows.length > PAGE_ROWS, durationMs };
    changeTableTab(tabId, { page, loading: false });
  } catch (cause) {
    if (isCurrent()) changeTableTab(tabId, { error: errorText(cause), loading: false });
  }
}

export async function countRows({ tabId, connectionId, type, table }: TableSource): Promise<void> {
  const { where } = tableTabOf(tabId).view;
  const { rows } = await rowsOf(connectionId, countQuery(type, table, where), 1);
  if (tableTabOf(tabId).view.where === where) changeTableTab(tabId, { total: Number(rows[0]?.[0]) });
}

/** What saving would send: where, and which edits. */
function pendingEdits({ tabId, connectionId, table }: TableSource) {
  const { page, edits } = tableTabOf(tabId);
  const names = { columns: page?.columns.map(({ name }) => name) ?? [], rows: page?.rows ?? [] };
  const binary = table.columns.filter(({ type }) => /^(binary|varbinary|bit|(tiny|medium|long)?blob)\b/i.test(type)).map(({ name }) => name);
  const rowEdits: readonly RowEdit[] = rowEditsOf(edits, names, table.primaryKey);
  return [browseSession(connectionId), { schema: table.schema, table: table.name, binary }, rowEdits] as const;
}

export function describeEdits(source: TableSource): Promise<readonly string[]> {
  return databaseApi.describeEdits(...pendingEdits(source));
}

/** Saves every change, then reads the page again: defaults and triggers may have filled in more. */
export async function saveEdits(source: TableSource): Promise<void> {
  const { tabId } = source;
  changeTableTab(tabId, { saving: true });
  try {
    await databaseApi.edit(...pendingEdits(source));
  } finally {
    changeTableTab(tabId, { saving: false });
  }
  changeTableTab(tabId, { total: null });
  await loadTable(source, { ...tableTabOf(tabId).view });
}
