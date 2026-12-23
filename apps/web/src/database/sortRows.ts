/** Sorting a result's own rows; a table tab asks the database instead (tableQuery.ts). */
import type { Cell, RowsResult } from "./api";

export interface RowSort {
  readonly column: number;
  readonly descending: boolean;
}

/** Up, then down, then as it came. */
export function nextSort(before: RowSort | null, column: number): RowSort | null {
  if (before?.column !== column) return { column, descending: false };
  return before.descending ? null : { column, descending: true };
}

const collator = new Intl.Collator(undefined, { numeric: true });

/** Numbers by value and text by language; NULL after everything. */
function compareCells(a: Cell, b: Cell): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  const difference = Number(a) - Number(b);
  return Number.isNaN(difference) || a === "" || b === "" ? collator.compare(a, b) : difference;
}

export function sortRows(rows: RowsResult["rows"], sort: RowSort | null): RowsResult["rows"] {
  if (!sort) return rows;
  const { column, descending } = sort;
  const sign = descending ? -1 : 1;
  return rows.toSorted((a, b) => sign * compareCells(a[column]!, b[column]!));
}
