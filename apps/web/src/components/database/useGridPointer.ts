/** Selecting a grid's cells with the mouse, and where its right-click menu opens. */
import { type MouseEvent, useEffect, useRef, useState } from "react";

import { type CellAt, type GridSelection, isSelected, selectCell } from "~/database/gridSelection";

import type { PointerAt } from "../workbench/PointerMenu";

/** The cell under the pointer; null outside the cells. */
export function cellUnder(event: MouseEvent): CellAt | null {
  const element = (event.target as HTMLElement).closest<HTMLElement>("[data-cell]");
  const [row, column] = element?.dataset["cell"]?.split(":").map(Number) ?? [];
  return row === undefined || column === undefined ? null : { row, column };
}

export function useGridPointer(selection: GridSelection | null, onSelect: (selection: GridSelection) => void) {
  const dragging = useRef(false);
  const [menuAt, setMenuAt] = useState<PointerAt | null>(null);
  useEffect(() => {
    const stop = () => (dragging.current = false);
    window.addEventListener("mouseup", stop);
    return () => window.removeEventListener("mouseup", stop);
  }, []);

  const onMouseDown = (event: MouseEvent) => {
    const cell = cellUnder(event);
    if (!cell || event.button !== 0) return;
    dragging.current = true;
    onSelect(event.shiftKey && selection ? { anchor: selection.anchor, focus: cell } : selectCell(cell));
  };
  const onMouseOver = (event: MouseEvent) => {
    const cell = dragging.current ? cellUnder(event) : null;
    if (cell && selection) onSelect({ anchor: selection.anchor, focus: cell });
  };
  const onContextMenu = (event: MouseEvent) => {
    const cell = cellUnder(event);
    if (!cell) return;
    event.preventDefault();
    if (!selection || !isSelected(selection, cell)) onSelect(selectCell(cell));
    setMenuAt({ x: event.clientX, y: event.clientY });
  };
  return { menuAt, closeMenu: () => setMenuAt(null), handlers: { onMouseDown, onMouseOver, onContextMenu } };
}
