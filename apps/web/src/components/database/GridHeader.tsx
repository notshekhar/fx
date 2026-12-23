/** A grid's header: names, types, sorting and widths. */
import { ArrowDownIcon, ArrowUpIcon, KeyRoundIcon, LinkIcon } from "lucide-react";
import type { PointerEvent } from "react";

import type { RowSort } from "~/database/sortRows";
import { cn } from "~/lib/utils";

import type { GridColumn } from "./DataGrid";
import { HEADER_HEIGHT, type PlacedColumn } from "./gridColumns";

export function ColumnKeyIcon({ column }: { column: Pick<GridColumn, "key"> }) {
  if (column.key === "primary") return <KeyRoundIcon aria-label="Primary key" className="size-3 shrink-0 text-warning" />;
  if (column.key === "foreign") return <LinkIcon aria-label="Foreign key" className="size-3 shrink-0 text-muted-foreground" />;
  return null;
}

function WidthHandle({ width, onResize, onFit }: { width: number; onResize: (width: number) => void; onFit: () => void }) {
  const start = (event: PointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const from = event.clientX;
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove = (move) => onResize(width + move.clientX - from);
    handle.onpointerup = () => {
      handle.onpointermove = null;
      handle.onpointerup = null;
    };
  };
  return (
    <span
      aria-hidden
      className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize after:absolute after:inset-y-1.5 after:left-1/2 after:w-px hover:after:bg-primary/60"
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={onFit}
      onPointerDown={start}
    />
  );
}

export function GridHeader({
  columns,
  placed,
  gutterWidth,
  sort,
  current,
  onSort,
  onResize,
  onFit,
}: {
  columns: readonly GridColumn[];
  placed: readonly PlacedColumn[];
  gutterWidth: number;
  sort: RowSort | null;
  /** The column of the cell the person is on. */
  current: number | undefined;
  onSort: ((column: number) => void) | null;
  onResize: (column: number, width: number) => void;
  onFit: (column: number) => void;
}) {
  return (
    <div className="sticky top-0 z-20 border-border/70 border-b bg-background" style={{ height: HEADER_HEIGHT }}>
      <div className="sticky left-0 z-10 h-full border-border/40 border-r bg-background" style={{ width: gutterWidth }} />
      {placed.map(({ index, left, width }) => {
        const column = columns[index]!;
        const sorted = sort?.column === index ? sort : null;
        const Arrow = sorted?.descending ? ArrowDownIcon : ArrowUpIcon;
        return (
          <div
            key={index}
            className={cn("absolute inset-y-0 border-border/40 border-r", current === index && "bg-accent/40 shadow-[inset_0_-1.5px_0_var(--primary)]", onSort && "cursor-pointer hover:bg-accent/50")}
            role="columnheader"
            style={{ left: gutterWidth + left, width }}
            title={`${column.name}${column.type ? ` · ${column.type}` : ""}`}
            onClick={() => onSort?.(index)}
          >
            <div className="flex h-full items-center gap-1.5 overflow-hidden px-2">
              <ColumnKeyIcon column={column} />
              <span className="shrink truncate font-medium text-[12px] text-foreground/90">{column.name}</span>
              <span className="min-w-0 flex-1 shrink-[4] truncate text-[10.5px] text-muted-foreground/65">{column.type}</span>
              {sorted ? <Arrow className="size-3 shrink-0 text-primary" /> : null}
            </div>
            <WidthHandle width={width} onFit={() => onFit(index)} onResize={(next) => onResize(index, next)} />
          </div>
        );
      })}
    </div>
  );
}
