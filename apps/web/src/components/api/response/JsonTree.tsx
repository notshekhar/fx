/** A JSON body as a tree to open and close. */
import { useMemo, useState } from "react";

import { isBranch, type Json, type JsonRow, jsonRows, LongNumber } from "~/api/json";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { MenuItem } from "../../ui/menu";
import { type PointerAt, PointerMenu } from "../../workbench/PointerMenu";
import { RowTree } from "../../workbench/RowTree";

const MAX_SHOWN = 400;

const textOf = (value: Json): string => (value instanceof LongNumber ? value.text : typeof value === "string" ? value : (JSON.stringify(value, writeLong, 2) ?? ""));

/** Unquoted, digit for digit. */
const { rawJSON } = JSON as unknown as { rawJSON: (text: string) => unknown };
const writeLong = (_key: string, value: unknown) => (value instanceof LongNumber ? rawJSON(value.text) : value);

function JsonValue({ value }: { value: Json }) {
  if (value === null) return <span className="text-muted-foreground">null</span>;
  if (typeof value === "string") {
    const shown = value.length > MAX_SHOWN ? `${value.slice(0, MAX_SHOWN)}…` : value;
    return <span className="min-w-0 truncate text-chip-green-foreground">"{shown}"</span>;
  }
  if (typeof value === "number" || typeof value === "boolean" || value instanceof LongNumber) return <span className="text-chip-orange-foreground">{textOf(value)}</span>;
  const count = Array.isArray(value) ? value.length : Object.keys(value).length;
  return <span className="text-muted-foreground/70">{Array.isArray(value) ? `[${count}]` : `{${count}}`}</span>;
}

export function JsonTree({ value }: { value: Json }) {
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [menuAt, setMenuAt] = useState<(PointerAt & { readonly row: JsonRow }) | null>(null);
  const rows = useMemo(() => jsonRows(value, toggled), [value, toggled]);
  const toggle = ({ key }: JsonRow) =>
    setToggled((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  if (!isBranch(value)) return <pre className="select-text whitespace-pre-wrap break-words p-3 font-mono text-xs">{textOf(value)}</pre>;
  return (
    <>
      <RowTree
        keepsOpen={() => false}
        label="Response body"
        renderRow={(row) => (
          <span className="flex min-w-0 gap-1.5 font-mono text-xs">
            <span className="shrink-0 text-chip-blue-foreground">{row.name}</span>
            <JsonValue value={row.value} />
          </span>
        )}
        rows={rows}
        onMenu={(row, x, y) => setMenuAt({ x, y, row })}
        onOpen={(row) => row.open !== undefined && toggle(row)}
        onToggle={toggle}
      />
      <PointerMenu at={menuAt} onClose={() => setMenuAt(null)}>
        {menuAt ? (
          <>
            <MenuItem onClick={() => void writeTextToClipboard(textOf(menuAt.row.value))}>Copy value</MenuItem>
            <MenuItem onClick={() => void writeTextToClipboard(`response.json${menuAt.row.key}`)}>Copy path for a script</MenuItem>
          </>
        ) : null}
      </PointerMenu>
    </>
  );
}
