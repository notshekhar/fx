/** `WHERE …` over a table's rows, with its columns completed. */
import { XIcon } from "lucide-react";
import { type KeyboardEvent, useState } from "react";

import type { SchemaColumn } from "~/database/api";
import { sqlName } from "~/database/sqlNames";
import { cn } from "~/lib/utils";
import type { DatabaseType } from "~/loop/databases";

const SHOWN_COLUMNS = 8;

/** The column name being written at the end of the filter. */
const lastWord = (text: string) => /[\p{L}\p{N}_]+$/u.exec(text)?.[0] ?? "";

function columnsFor(text: string, columns: readonly SchemaColumn[]): readonly SchemaColumn[] {
  const word = lastWord(text).toLowerCase();
  const inString = (text.split("'").length - 1) % 2 === 1;
  if (!word || inString) return [];
  const found = columns.filter(({ name }) => name.toLowerCase().includes(word) && name.toLowerCase() !== word);
  return found.toSorted((a, b) => Number(b.name.toLowerCase().startsWith(word)) - Number(a.name.toLowerCase().startsWith(word))).slice(0, SHOWN_COLUMNS);
}

export function TableFilterBar({
  where,
  columns,
  type,
  disabled,
  onFilter,
}: {
  where: string;
  columns: readonly SchemaColumn[];
  type: DatabaseType;
  disabled: boolean;
  onFilter: (where: string) => void;
}) {
  const [draft, setDraft] = useState(where);
  const [inForce, setInForce] = useState(where);
  // One set from a cell shows here too. Not a key: a new input would lose the focus.
  if (inForce !== where) {
    setInForce(where);
    setDraft(where);
  }
  const [picked, setPicked] = useState(0);
  const [closed, setClosed] = useState(true);
  const suggested = closed ? [] : columnsFor(draft, columns);

  const complete = (column: SchemaColumn) => {
    setDraft(`${draft.slice(0, draft.length - lastWord(draft).length)}${sqlName(type, column.name)} `);
    setClosed(true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && suggested.length > 0) {
      event.preventDefault();
      setPicked((picked + step + suggested.length) % suggested.length);
    } else if ((event.key === "Tab" || event.key === "Enter") && suggested[picked]) {
      event.preventDefault();
      complete(suggested[picked]);
    } else if (event.key === "Enter") {
      setClosed(true);
      onFilter(draft.trim());
    } else if (event.key === "Escape") {
      event.stopPropagation();
      if (suggested.length > 0) setClosed(true);
      else setDraft(where);
    }
  };

  return (
    <div className="relative flex min-w-0 flex-1 items-center gap-2 pl-1">
      <span className="shrink-0 font-medium font-mono text-[11px] text-chip-violet-foreground">WHERE</span>
      <input
        aria-label="Filter rows"
        className="h-7 min-w-0 flex-1 bg-transparent font-mono text-[12px] outline-none placeholder:text-muted-foreground/50 disabled:opacity-50"
        disabled={disabled}
        placeholder={columns[0] ? `${sqlName(type, columns[0].name)} = …  then press Enter` : ""}
        spellCheck={false}
        value={draft}
        onBlur={() => setClosed(true)}
        onChange={(event) => {
          setDraft(event.target.value);
          setPicked(0);
          setClosed(false);
        }}
        onKeyDown={onKeyDown}
      />
      {draft || where ? (
        <button
          aria-label="Clear the filter"
          className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
          disabled={disabled}
          type="button"
          onClick={() => {
            setDraft("");
            if (where) onFilter("");
          }}
        >
          <XIcon className="size-3.5" />
        </button>
      ) : null}
      {suggested.length > 0 ? (
        <div className="dropdown-glass absolute top-full left-12 z-40 mt-1 min-w-52 rounded-lg p-1">
          {suggested.map((column, index) => (
            <button
              key={column.name}
              className={cn("flex w-full items-center gap-3 rounded px-2 py-1 text-left font-mono text-[12px]", index === picked && "bg-accent")}
              tabIndex={-1}
              type="button"
              // Before the input's blur would close the list.
              onMouseDown={(event) => {
                event.preventDefault();
                complete(column);
              }}
            >
              <span className="min-w-0 flex-1 truncate">{column.name}</span>
              <span className="text-[11px] text-muted-foreground">{column.type}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
