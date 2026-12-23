/** A table tab's grid: its rows with the changes on them, and what can be done to them. */
import { useState } from "react";

import type { DatabaseSchema, SchemaTable } from "~/database/api";
import { type CellAt, type GridSelection, selectCell, selectedRows, selectionBounds } from "~/database/gridSelection";
import { openTableRows } from "~/database/openTableRows";
import { nextSort } from "~/database/sortRows";
import { countEdits, type ShownRow, shownRows, type TableEdits, withCell, withRowAdded, withRowsDeleted } from "~/database/tableEdits";
import { columnIs, type TableView } from "~/database/tableQuery";
import { changeTableTab, loadTable, type TableSource, type TableTabState } from "~/database/tableTabs";
import { useDatabaseWorkspace } from "~/database/workspaceStore";
import type { DatabaseConnection } from "~/loop/databases";

import type { GridColumn } from "./DataGrid";

function gridColumns(state: TableTabState, table: SchemaTable): GridColumn[] {
  const types = new Map(table.columns.map((column) => [column.name, column.type]));
  const foreign = new Set(table.foreignKeys.flatMap(({ columns }) => columns));
  return (state.page?.columns ?? []).map(({ name, type }) => ({
    name,
    type: types.get(name) ?? type,
    key: table.primaryKey.includes(name) ? "primary" : foreign.has(name) ? "foreign" : undefined,
  }));
}

/** Past the end when a refresh brought fewer rows. */
function insideGrid(selection: GridSelection | null, rows: readonly ShownRow[]): GridSelection | null {
  return selection && selectionBounds(selection).bottom < rows.length ? selection : null;
}

export interface TableGridInput {
  readonly connection: DatabaseConnection;
  readonly schema: DatabaseSchema;
  readonly table: SchemaTable;
  readonly source: TableSource;
  readonly state: TableTabState;
}

/** Reading other rows: sorted, filtered, or in the table a foreign key points at. */
function tableMoves({ connection, schema, table, source, state }: TableGridInput, columns: readonly GridColumn[], rows: readonly ShownRow[]) {
  const { view } = state;
  const { type } = connection;
  const load = (next: Partial<TableView>) => void loadTable(source, { ...view, ...next });
  const at = view.sort ? columns.findIndex(({ name }) => name === view.sort!.column) : -1;
  const sort = at < 0 ? null : { column: at, descending: view.sort!.descending };
  const sortBy = (column: number) => {
    const next = nextSort(sort, column);
    load({ sort: next && { column: columns[next.column]!.name, descending: next.descending }, page: 0 });
  };
  const filterBy = ({ row, column }: CellAt) => {
    const value = rows[row]?.cells[column];
    if (value === undefined) return;
    const condition = columnIs(type, columns[column]!.name, value);
    load({ where: view.where ? `(${view.where}) AND ${condition}` : condition, page: 0 });
  };
  /** Opens the row a single-column foreign key points at; null for the other cells. */
  const followOf = ({ row, column }: CellAt) => {
    const value = rows[row]?.cells[column];
    const key = table.foreignKeys.find((entry) => entry.columns.length === 1 && entry.columns[0] === columns[column]?.name);
    const target = key && schema.tables.find((entry) => entry.schema === key.schema && entry.name === key.table);
    if (!target || typeof value !== "string") return null;
    return () => openTableRows(connection, target, columnIs(type, key.targetColumns[0]!, value));
  };
  return { load, sort, sortBy, filterBy, followOf };
}

export function useTableGrid(input: TableGridInput) {
  const { table, source, state } = input;
  const { page, edits } = state;
  const [selected, select] = useState<GridSelection | null>(null);
  const columns = gridColumns(state, table);
  const saved = { columns: columns.map(({ name }) => name), rows: page?.rows ?? [] };
  const rows = page ? shownRows(saved, edits) : [];
  const selection = insideGrid(selected, rows);
  const isTable = table.kind === "table";
  const hasKey = table.primaryKey.length > 0;

  const change = (next: TableEdits) => {
    changeTableTab(source.tabId, { edits: next });
    useDatabaseWorkspace.getState().keepTable(source.tabId);
  };
  // An added row can be changed without a key to find it by.
  const canChange = (row: number) => isTable && (hasKey || row >= saved.rows.length);
  const canEdit = ({ row }: CellAt) => canChange(row) && rows[row]?.state !== "deleted";
  const setCell = ({ row, column }: CellAt, value: string | null) => change(withCell(edits, saved, row, saved.columns[column]!, value));
  const clearSelected = () => {
    if (!selection) return;
    const { left, right } = selectionBounds(selection);
    const names = saved.columns.slice(left, right + 1);
    const editable = selectedRows(selection).filter((row) => canEdit({ row, column: left }));
    change(editable.reduce((next, row) => names.reduce((edited, name) => withCell(edited, saved, row, name, null), next), edits));
  };
  const deleteSelected = () => {
    if (selection) change(withRowsDeleted(edits, saved, selectedRows(selection).filter(canChange)));
  };
  const addRow = () => {
    change(withRowAdded(edits));
    select(selectCell({ row: rows.length, column: 0 }));
  };
  return {
    columns,
    rows,
    selection,
    select,
    isTable,
    dirty: countEdits(edits) > 0,
    canChange,
    canEdit,
    setCell,
    clearSelected,
    deleteSelected,
    addRow,
    ...tableMoves(input, columns, rows),
  };
}

export type TableGrid = ReturnType<typeof useTableGrid>;
