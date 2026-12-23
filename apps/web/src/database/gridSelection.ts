/** Which cells of a grid are selected: a rectangle from where it started to where it is now. */
export interface CellAt {
  readonly row: number;
  readonly column: number;
}

export interface GridSelection {
  readonly anchor: CellAt;
  /** The cell the keyboard moves and edits. */
  readonly focus: CellAt;
}

export interface GridSize {
  readonly rows: number;
  readonly columns: number;
}

export const selectCell = (cell: CellAt): GridSelection => ({ anchor: cell, focus: cell });

export function selectionBounds({ anchor, focus }: GridSelection) {
  return {
    top: Math.min(anchor.row, focus.row),
    bottom: Math.max(anchor.row, focus.row),
    left: Math.min(anchor.column, focus.column),
    right: Math.max(anchor.column, focus.column),
  };
}

export function selectedRows(selection: GridSelection): number[] {
  const { top, bottom } = selectionBounds(selection);
  return Array.from({ length: bottom - top + 1 }, (_, index) => top + index);
}

const clamp = (value: number, count: number) => Math.max(0, Math.min(count - 1, value));

/** How far a key moves the focus; null for keys that don't. */
function stepOf(key: string, jump: boolean, pageRows: number, size: GridSize): CellAt | null {
  switch (key) {
    case "ArrowUp":
      return { row: jump ? -size.rows : -1, column: 0 };
    case "ArrowDown":
      return { row: jump ? size.rows : 1, column: 0 };
    case "ArrowLeft":
      return { row: 0, column: jump ? -size.columns : -1 };
    case "ArrowRight":
      return { row: 0, column: jump ? size.columns : 1 };
    case "PageUp":
      return { row: -pageRows, column: 0 };
    case "PageDown":
      return { row: pageRows, column: 0 };
    case "Home":
      return { row: jump ? -size.rows : 0, column: -size.columns };
    case "End":
      return { row: jump ? size.rows : 0, column: size.columns };
    default:
      return null;
  }
}

export interface GridKey {
  readonly key: string;
  /** Keeps the anchor: the selection grows. */
  readonly extend: boolean;
  /** To the edge. */
  readonly jump: boolean;
}

export function moveSelection(selection: GridSelection, { key, extend, jump }: GridKey, size: GridSize, pageRows: number): GridSelection | null {
  const step = stepOf(key, jump, pageRows, size);
  if (!step || size.rows === 0 || size.columns === 0) return null;
  const focus = { row: clamp(selection.focus.row + step.row, size.rows), column: clamp(selection.focus.column + step.column, size.columns) };
  return extend ? { anchor: selection.anchor, focus } : selectCell(focus);
}

export function isSelected(selection: GridSelection, { row, column }: CellAt): boolean {
  const { top, bottom, left, right } = selectionBounds(selection);
  return row >= top && row <= bottom && column >= left && column <= right;
}
