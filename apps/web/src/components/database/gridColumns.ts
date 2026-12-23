/** How wide a grid's columns are, and which of them are on screen. */
import type { GridColumn } from "./DataGrid";

export const ROW_HEIGHT = 28;
export const HEADER_HEIGHT = 34;
const MIN_WIDTH = 64;
const MAX_FIRST_WIDTH = 340;
/** One character of the grid's 12px mono font. */
const CHAR_WIDTH = 7.25;
const CELL_PADDING = 26;
/** Rows looked at to choose a width: enough to be right, few enough to be instant. */
const SAMPLED_ROWS = 60;

type Rows = readonly { readonly cells: readonly (string | null | undefined)[] }[];

const fitting = (chars: number) => Math.round(Math.min(MAX_FIRST_WIDTH, Math.max(MIN_WIDTH, chars * CHAR_WIDTH + CELL_PADDING)));

export function firstWidths(columns: readonly GridColumn[], rows: Rows): number[] {
  const sample = rows.slice(0, SAMPLED_ROWS);
  return columns.map(({ name, type }, index) => {
    // The header holds an icon too.
    const header = name.length + 2 + Math.min(type.length, 12) * 0.85;
    return fitting(sample.reduce((widest, { cells }) => Math.max(widest, Math.min(cells[index]?.length ?? 4, 60)), header));
  });
}

export const clampWidth = (width: number) => Math.max(MIN_WIDTH, Math.round(width));

export interface PlacedColumn {
  readonly index: number;
  readonly left: number;
  readonly width: number;
}

export function placeColumns(widths: readonly number[]): { readonly placed: readonly PlacedColumn[]; readonly total: number } {
  let total = 0;
  const placed = widths.map((width, index) => {
    const left = total;
    total += width;
    return { index, left, width };
  });
  return { placed, total };
}

export const visibleColumns = (placed: readonly PlacedColumn[], from: number, to: number) =>
  placed.filter(({ left, width }) => left + width > from && left < to);

/** The scroll position that brings `start…start + size` into a window of `view`, moving as little as possible. */
export function scrollToShow(current: number, view: number, start: number, size: number): number {
  if (start < current) return start;
  return start + size > current + view ? start + size - view : current;
}
