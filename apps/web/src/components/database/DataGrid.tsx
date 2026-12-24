/**
 * Rows in a grid: only what is on screen is drawn, cells select like in a
 * sheet, and a table's cells can be edited in place.
 */
import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { type GridAction, gridAction } from "~/database/gridKeys";
import { type CellAt, type GridSelection, type GridSize, moveSelection } from "~/database/gridSelection";
import type { RowSort } from "~/database/sortRows";
import type { ShownRow } from "~/database/tableEdits";

import type { CellValue } from "./CellText";
import type { EditEnd } from "./GridCell";
import { clampWidth, firstWidths, HEADER_HEIGHT, type PlacedColumn, placeColumns, ROW_HEIGHT, visibleColumns } from "./gridColumns";
import { GridHeader } from "./GridHeader";
import { type ActiveEdit, GridRow } from "./GridRow";
import { PointerMenu } from "../workbench/PointerMenu";
import { scrollToShow } from "../workbench/scrollToShow";
import { useElementSize } from "../workbench/useElementSize";
import { cellUnder, useGridPointer } from "./useGridPointer";

export interface GridColumn {
  readonly name: string;
  readonly type: string;
  readonly key?: "primary" | "foreign" | undefined;
}

interface GridEditing {
  readonly canEdit: (cell: CellAt) => boolean;
  readonly onEdit: (cell: CellAt, value: string | null) => void;
  /** Backspace: empties the selected cells. */
  readonly onClear: () => void;
}

export interface DataGridProps {
  readonly label: string;
  readonly columns: readonly GridColumn[];
  readonly rows: readonly ShownRow[];
  /** The number shown beside the first row. */
  readonly firstNumber?: number;
  readonly selection: GridSelection | null;
  readonly onSelect: (selection: GridSelection) => void;
  /** By number: a join can bring two columns of one name. */
  readonly sort: RowSort | null;
  readonly onSort: ((column: number) => void) | null;
  readonly editing: GridEditing | null;
  /** Goes to the row a foreign key's cell points at; null for the other cells. */
  readonly followOf: ((cell: CellAt) => (() => void) | null) | null;
  readonly onCopy: () => void;
  /** Space: shows or hides the whole value. */
  readonly onInspect: () => void;
  /** The right-click menu for the selection. */
  readonly menu: ReactNode;
}

const OVERSCAN_ROWS = 6;
const KEY_AFTER_EDIT: Readonly<Record<EditEnd, string | null>> = { stay: null, down: "ArrowDown", right: "ArrowRight", left: "ArrowLeft" };

/** Where the grid is scrolled to, and moving it so a cell shows. */
function useGridScroll(gutterWidth: number) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useElementSize(ref);
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const onScroll = () => {
    const element = ref.current;
    if (element) setScroll({ top: element.scrollTop, left: element.scrollLeft });
  };
  const show = (row: number, column: PlacedColumn | undefined) => {
    const element = ref.current;
    if (!element || !column) return;
    element.scrollTop = scrollToShow(element.scrollTop, element.clientHeight - HEADER_HEIGHT, row * ROW_HEIGHT, ROW_HEIGHT);
    element.scrollLeft = scrollToShow(element.scrollLeft, element.clientWidth - gutterWidth, column.left, column.width);
  };
  return { ref, size, scroll, onScroll, show };
}

/** An added row goes below the others, most often out of sight: scroll down to it. */
function useShowAddedRow(ref: RefObject<HTMLDivElement | null>, rows: readonly ShownRow[]) {
  const added = rows.reduce((count, { state }) => count + (state === "added" ? 1 : 0), 0);
  const before = useRef(added);
  useEffect(() => {
    if (added > before.current) ref.current?.scrollTo({ top: ref.current.scrollHeight, left: 0 });
    before.current = added;
  }, [ref, added]);
}

/** Column widths: fitted to the first rows, then as the person drags them. */
function useColumnWidths(columns: readonly GridColumn[], rows: readonly ShownRow[]) {
  const signature = columns.map(({ name }) => name).join("\u0000");
  const [state, setState] = useState(() => ({ signature, widths: firstWidths(columns, rows) }));
  // Other columns are another table: fit again, in this same render.
  const current = state.signature === signature ? state : { signature, widths: firstWidths(columns, rows) };
  if (current !== state) setState(current);
  const resize = (column: number, width: number) =>
    setState((before) => ({ ...before, widths: before.widths.with(column, clampWidth(width)) }));
  const fit = (column: number) => resize(column, firstWidths(columns, rows)[column]!);
  return { widths: current.widths, resize, fit };
}

export function DataGrid(props: DataGridProps) {
  const { label, columns, rows, firstNumber = 1, selection, onSelect, sort, onSort, editing, followOf, onCopy, onInspect, menu } = props;
  const gutterWidth = Math.max(40, String(firstNumber + rows.length).length * 7.5 + 18);
  const { ref, size, scroll, onScroll, show } = useGridScroll(gutterWidth);
  useShowAddedRow(ref, rows);
  const { widths, resize, fit } = useColumnWidths(columns, rows);
  const { placed, total } = placeColumns(widths);
  const [edit, setEdit] = useState<ActiveEdit | null>(null);
  const pointer = useGridPointer(selection, onSelect);
  const gridSize: GridSize = { rows: rows.length, columns: columns.length };

  const moveTo = (next: GridSelection) => {
    onSelect(next);
    show(next.focus.row, placed[next.focus.column]);
  };
  const startEdit = (cell: CellAt, typed: string | null) => {
    if (editing?.canEdit(cell)) setEdit({ cell, typed });
  };
  const endEdit = (then: EditEnd) => {
    setEdit(null);
    ref.current?.focus({ preventScroll: true });
    const key = KEY_AFTER_EDIT[then];
    const next = key && selection ? moveSelection(selection, { key, extend: false, jump: false }, gridSize, 1) : null;
    if (next) moveTo(next);
  };
  const commitEdit = (cell: CellAt, value: CellValue, then: EditEnd) => {
    if (value !== undefined && value !== rows[cell.row]?.cells[cell.column]) editing?.onEdit(cell, value);
    endEdit(then);
  };
  const act = (action: GridAction) => {
    if (action.do === "select") moveTo(action.selection);
    else if (action.do === "edit") startEdit(selection!.focus, action.typed);
    else ({ copy: onCopy, inspect: onInspect, clear: () => editing?.onClear() })[action.do]();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const pageRows = Math.max(1, Math.floor((size.height - HEADER_HEIGHT) / ROW_HEIGHT) - 1);
    const action = gridAction(event, { selection, size: gridSize, pageRows, editable: editing !== null });
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    act(action);
  };

  const firstRow = Math.max(0, Math.floor(scroll.top / ROW_HEIGHT) - OVERSCAN_ROWS);
  const lastRow = Math.min(rows.length, Math.ceil((scroll.top + size.height) / ROW_HEIGHT) + OVERSCAN_ROWS);
  const shown = visibleColumns(placed, scroll.left, scroll.left + size.width);

  return (
    <div
      ref={ref}
      aria-colcount={columns.length}
      aria-label={label}
      aria-rowcount={rows.length}
      className="relative min-h-0 flex-1 select-none overflow-auto overscroll-contain font-mono database-scroll text-[12px] outline-none"
      role="grid"
      tabIndex={0}
      {...pointer.handlers}
      onDoubleClick={(event) => {
        const cell = cellUnder(event);
        if (cell) startEdit(cell, null);
      }}
      onKeyDown={onKeyDown}
      onScroll={onScroll}
    >
      <div className="relative min-w-full" style={{ width: gutterWidth + total, height: HEADER_HEIGHT + rows.length * ROW_HEIGHT }}>
        <GridHeader columns={columns} current={selection?.focus.column} gutterWidth={gutterWidth} placed={shown} sort={sort} onFit={fit} onResize={resize} onSort={onSort} />
        {rows.slice(firstRow, lastRow).map((row, offset) => {
          const index = firstRow + offset;
          return (
            <GridRow
              key={index}
              columns={columns}
              edit={edit?.cell.row === index ? edit : null}
              followOf={followOf}
              gutterWidth={gutterWidth}
              index={index}
              number={row.state === "added" ? "+" : String(firstNumber + index)}
              placed={shown}
              row={row}
              selection={selection}
              onCancelEdit={() => endEdit("stay")}
              onCommitEdit={commitEdit}
              onSelectRow={(extend) => {
                const anchor = extend && selection ? selection.anchor.row : index;
                onSelect({ anchor: { row: anchor, column: 0 }, focus: { row: index, column: columns.length - 1 } });
              }}
            />
          );
        })}
      </div>
      <PointerMenu at={pointer.menuAt} returnFocus={ref} onClose={pointer.closeMenu}>
        {menu}
      </PointerMenu>
    </div>
  );
}
