/** One row of a grid: its number and the cells on screen. */
import type { CSSProperties } from "react";

import { type CellAt, type GridSelection, isSelected } from "~/database/gridSelection";
import type { ShownRow } from "~/database/tableEdits";
import { cn } from "~/lib/utils";

import type { GridColumn } from "./DataGrid";
import type { CellValue } from "./CellText";
import { CellInput, type EditEnd, GridCell } from "./GridCell";
import { HEADER_HEIGHT, type PlacedColumn, ROW_HEIGHT } from "./gridColumns";

export interface ActiveEdit {
  readonly cell: CellAt;
  /** The character that started it, or null when the value is edited as it is. */
  readonly typed: string | null;
}

const ROW_TINT: Readonly<Record<ShownRow["state"], string>> = {
  same: "",
  changed: "",
  added: "bg-success/10",
  deleted: "bg-destructive/10 line-through opacity-60",
};

export function GridRow({
  columns,
  edit,
  followOf,
  gutterWidth,
  index,
  number,
  placed,
  row,
  selection,
  onCancelEdit,
  onCommitEdit,
  onSelectRow,
}: {
  columns: readonly GridColumn[];
  edit: ActiveEdit | null;
  followOf: ((cell: CellAt) => (() => void) | null) | null;
  gutterWidth: number;
  index: number;
  number: string;
  placed: readonly PlacedColumn[];
  row: ShownRow;
  selection: GridSelection | null;
  onCancelEdit: () => void;
  onCommitEdit: (cell: CellAt, value: CellValue, then: EditEnd) => void;
  onSelectRow: (extend: boolean) => void;
}) {
  const style: CSSProperties = { top: HEADER_HEIGHT + index * ROW_HEIGHT, height: ROW_HEIGHT };
  const current = selection?.focus.row === index;
  return (
    <div className={cn("absolute inset-x-0 border-border/40 border-b hover:bg-accent/30", current && "bg-accent/40", ROW_TINT[row.state])} role="row" style={style}>
      <div
        className={cn(
          "sticky left-0 z-10 flex h-full cursor-default items-center justify-end border-border/40 border-r bg-background px-2 text-[11px] tabular-nums hover:text-foreground",
          current ? "font-medium text-primary" : "text-muted-foreground/60",
        )}
        style={{ width: gutterWidth }}
        onMouseDown={(event) => {
          event.stopPropagation();
          onSelectRow(event.shiftKey);
        }}
      >
        {number}
      </div>
      {placed.map(({ index: column, left, width }) => {
        const cell = { row: index, column };
        const value = row.cells[column];
        const { name, type } = columns[column]!;
        return (
          <div key={column} className="absolute inset-y-0" data-cell={`${index}:${column}`} role="gridcell" style={{ left: gutterWidth + left, width }}>
            {edit?.cell.column === column ? (
              <CellInput typed={edit.typed} value={value} onCancel={onCancelEdit} onCommit={(next, then) => onCommitEdit(cell, next, then)} />
            ) : (
              <GridCell
                changed={row.changedColumns.has(name)}
                focused={current && selection.focus.column === column}
                selected={selection !== null && isSelected(selection, cell)}
                type={type}
                value={value}
                onFollow={followOf?.(cell) ?? null}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
