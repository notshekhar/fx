/** A name/value table: headers, params, variables, form fields. The empty last row is where the next one is typed. */
import { type Row, row as newRow } from "@oren/api-client";
import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Checkbox } from "../ui/checkbox";
import { CodeField } from "./editor/CodeField";

const CELL = "flex h-7 min-w-0 items-center border-border/50 px-2";

interface RowTableProps<R extends Row> {
  readonly rows: readonly R[];
  readonly onChange: (rows: readonly R[]) => void;
  readonly nameLabel?: string;
  readonly valueLabel?: string;
  /** Names come from elsewhere, so rows can't be added, removed or switched off. */
  readonly fixed?: boolean;
  /** Every row has to have a value. */
  readonly required?: boolean;
  /** Draws the value in place of the usual field. */
  readonly renderValue?: (row: R, change: (value: string) => void) => ReactNode;
  /** A control at the end of a row. */
  readonly renderExtra?: (row: R, change: (row: R) => void) => ReactNode;
}

function NameCell({ value, label, fixed, onChange }: { value: string; label: string; fixed: boolean; onChange: (name: string) => void }) {
  return (
    <input
      aria-label={label}
      className="w-full bg-transparent font-mono text-xs outline-none placeholder:text-muted-foreground/50"
      placeholder={label}
      readOnly={fixed}
      spellCheck={false}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function TableRow<R extends Row>({ row, isNew, table, onRow, onRemove }: { row: R; isNew: boolean; table: RowTableProps<R>; onRow: (row: R) => void; onRemove: () => void }) {
  const { nameLabel = "Name", valueLabel = "Value", fixed = false, required = false, renderValue, renderExtra } = table;
  const isMissing = required && row.value.trim() === "";
  const changeValue = (value: string) => onRow({ ...row, value });
  return (
    <div className={cn("group/line flex border-border/50 border-b", !row.enabled && "opacity-50")}>
      {fixed ? null : (
        <div className="flex w-8 shrink-0 items-center justify-center">
          {isNew ? null : <Checkbox aria-label="Use this row" checked={row.enabled} className="sm:size-3.5" onCheckedChange={(enabled) => onRow({ ...row, enabled })} />}
        </div>
      )}
      <div className={cn(CELL, "w-[36%] shrink-0", !fixed && "border-l")}>
        <NameCell fixed={fixed} label={nameLabel} value={row.name} onChange={(name) => onRow({ ...row, name })} />
      </div>
      <div className={cn(CELL, "flex-1 border-l", isMissing && "bg-destructive/12 [&_.cm-placeholder]:text-destructive! [&_.cm-placeholder]:opacity-100!")}>
        {renderValue?.(row, changeValue) ?? <CodeField label={valueLabel} placeholder={isMissing ? "Needs a value" : valueLabel} value={row.value} onChange={changeValue} />}
      </div>
      {isNew ? null : renderExtra?.(row, onRow)}
      {fixed ? null : (
        <button
          aria-label="Remove"
          className={cn("flex w-7 shrink-0 cursor-pointer items-center justify-center text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover/line:opacity-100", isNew && "invisible")}
          type="button"
          onClick={onRemove}
        >
          <XIcon className="size-3" />
        </button>
      )}
    </div>
  );
}

export function RowTable<R extends Row>(props: RowTableProps<R>) {
  const { rows, onChange, fixed = false } = props;
  // `Row` is all a new row needs: what else a row has is optional or falsy when absent.
  const shown = fixed ? rows : [...rows, newRow() as R];
  return (
    <div className="border-border/50 border-t first:border-t-0">
      {shown.map((row, index) => (
        <TableRow
          key={index}
          isNew={index === rows.length}
          row={row}
          table={props}
          onRemove={() => onChange(rows.toSpliced(index, 1))}
          onRow={(next) => onChange(index === rows.length ? [...rows, next] : rows.with(index, next))}
        />
      ))}
    </div>
  );
}

/** A heading over one of several tables or editors. */
export function PartTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-center justify-between gap-2 px-3 font-medium text-[11px] text-muted-foreground">
      <span>{children}</span>
      {aside}
    </div>
  );
}
