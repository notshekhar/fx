/** Changes made in a table's grid and not saved yet. Rows are numbered as shown: the page's, then the added ones. */
import type { Cell, RowEdit, RowValues } from "./api";

export interface TableEdits {
  readonly changed: Readonly<Record<number, RowValues>>;
  readonly deleted: readonly number[];
  /** Only the columns that were filled in; the database gives the others their default. */
  readonly added: readonly RowValues[];
}

export const NO_EDITS: TableEdits = { changed: {}, deleted: [], added: [] };

/** The page the edits were made on. */
export interface EditedPage {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly Cell[])[];
}

export interface ShownRow {
  /** `undefined`: an added row's cell that will get its default. */
  readonly cells: readonly (Cell | undefined)[];
  readonly state: "same" | "changed" | "added" | "deleted";
  readonly changedColumns: ReadonlySet<string>;
}

export function countEdits({ changed, deleted, added }: TableEdits): number {
  const alsoDeleted = deleted.filter((row) => row in changed).length;
  return Object.keys(changed).length - alsoDeleted + deleted.length + added.length;
}

function without<K extends PropertyKey, V>(record: Readonly<Record<K, V>>, key: K): Record<K, V> {
  const { [key]: _removed, ...rest } = record;
  return rest as Record<K, V>;
}

/** Writing back what was there takes the change away again. */
export function withCell(edits: TableEdits, page: EditedPage, row: number, column: string, value: Cell): TableEdits {
  const addedAt = row - page.rows.length;
  if (addedAt >= 0) {
    return { ...edits, added: edits.added.map((values, index) => (index === addedAt ? { ...values, [column]: value } : values)) };
  }
  const original = page.rows[row]![page.columns.indexOf(column)];
  const before = edits.changed[row] ?? {};
  const values = value === original ? without(before, column) : { ...before, [column]: value };
  const changed = Object.keys(values).length === 0 ? without(edits.changed, row) : { ...edits.changed, [row]: values };
  return { ...edits, changed };
}

export function withRowAdded(edits: TableEdits, values: RowValues = {}): TableEdits {
  return { ...edits, added: [...edits.added, values] };
}

/** Marks rows for deletion, or takes the mark off when all of them have it. Added rows just go. */
export function withRowsDeleted(edits: TableEdits, page: EditedPage, rows: readonly number[]): TableEdits {
  const saved = rows.filter((row) => row < page.rows.length);
  const gone = new Set(rows.map((row) => row - page.rows.length));
  const restore = saved.length > 0 && saved.every((row) => edits.deleted.includes(row));
  const others = edits.deleted.filter((row) => !saved.includes(row));
  return {
    ...edits,
    deleted: restore ? others : [...others, ...saved],
    added: edits.added.filter((_values, index) => !gone.has(index)),
  };
}

const NOTHING_CHANGED: ReadonlySet<string> = new Set();

export function shownRows({ columns, rows }: EditedPage, { changed, deleted, added }: TableEdits): ShownRow[] {
  const saved = rows.map((cells, index): ShownRow => {
    const values = changed[index];
    const state = deleted.includes(index) ? "deleted" : values ? "changed" : "same";
    if (!values) return { cells, state, changedColumns: NOTHING_CHANGED };
    return { cells: cells.map((cell, at) => (columns[at]! in values ? values[columns[at]!] : cell)), state, changedColumns: new Set(Object.keys(values)) };
  });
  const fresh = added.map((values): ShownRow => ({ cells: columns.map((column) => values[column]), state: "added", changedColumns: NOTHING_CHANGED }));
  return [...saved, ...fresh];
}

/** The edits as core saves them: deletes first, so a freed key can be used again. */
export function rowEditsOf(edits: TableEdits, page: EditedPage, primaryKey: readonly string[]): RowEdit[] {
  const keyOf = (row: number): RowValues => Object.fromEntries(primaryKey.map((column) => [column, page.rows[row]![page.columns.indexOf(column)]!]));
  const updates = Object.entries(edits.changed).filter(([row]) => !edits.deleted.includes(Number(row)));
  return [
    ...edits.deleted.map((row): RowEdit => ({ kind: "delete", key: keyOf(row) })),
    ...updates.map(([row, values]): RowEdit => ({ kind: "update", key: keyOf(Number(row)), values })),
    ...edits.added.map((values): RowEdit => ({ kind: "insert", values })),
  ];
}
