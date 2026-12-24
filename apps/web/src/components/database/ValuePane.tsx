/** The selected cell's whole value under the grid, with JSON laid out. */
import { CopyIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import type { CellValue } from "./CellText";
import type { GridColumn } from "./DataGrid";
import { IconButton } from "../workbench/IconButton";

function laidOut(value: string): string {
  if (!/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

/** JSON whose numbers JavaScript would round is left as it is. */
const isSafeToLayOut = (value: string) => !/\d{16,}/.test(value);

/** Keyed by its cell, so moving on starts from the next one's value. */
function ValueText({ value, onEdit }: { value: CellValue; onEdit: ((value: string) => void) | null }) {
  const first = typeof value === "string" ? (isSafeToLayOut(value) ? laidOut(value) : value) : "";
  const [draft, setDraft] = useState(first);
  return (
    <textarea
      aria-label="Value"
      className="min-h-0 flex-1 resize-none bg-transparent px-3 py-2 font-mono text-[12px] leading-[1.6] outline-none placeholder:text-muted-foreground/50 placeholder:italic"
      placeholder={value === null ? "NULL" : value === undefined ? "default" : "empty"}
      readOnly={!onEdit}
      spellCheck={false}
      value={draft}
      onBlur={() => draft !== first && onEdit?.(draft)}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => event.stopPropagation()}
    />
  );
}

export function ValuePane({
  cellKey,
  column,
  value,
  onEdit,
  onClose,
}: {
  cellKey: string;
  column: GridColumn;
  value: CellValue;
  onEdit: ((value: string) => void) | null;
  onClose: () => void;
}) {
  return (
    <div className="flex h-44 shrink-0 flex-col border-border/70 border-t bg-card">
      <div className="flex h-8 shrink-0 items-center gap-2 pr-1.5 pl-3 text-xs">
        <span className="truncate font-medium">{column.name}</span>
        <span className="truncate text-muted-foreground/80">{column.type}</span>
        <span className="flex-1" />
        {typeof value === "string" ? (
          <>
            <span className="shrink-0 text-[11px] text-muted-foreground/70 tabular-nums">{value.length.toLocaleString()} characters</span>
            <IconButton label="Copy value" onClick={() => void writeTextToClipboard(value)}>
              <CopyIcon />
            </IconButton>
          </>
        ) : null}
        <IconButton hint="Space" label="Hide value" onClick={onClose}>
          <XIcon />
        </IconButton>
      </div>
      <ValueText key={`${cellKey}:${value}`} value={value} onEdit={onEdit} />
    </div>
  );
}
