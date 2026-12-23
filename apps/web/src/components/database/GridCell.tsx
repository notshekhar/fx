/** One cell of a grid, and the input it turns into. */
import { ArrowUpRightIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { isNumericType } from "~/database/cellKind";
import { cn } from "~/lib/utils";

import { CellText, type CellValue } from "./CellText";

export function GridCell({
  value,
  type,
  selected,
  focused,
  changed,
  onFollow,
}: {
  value: CellValue;
  /** The column's type. */
  type: string;
  selected: boolean;
  focused: boolean;
  changed: boolean;
  /** Goes to the row a foreign key points at. */
  onFollow: (() => void) | null;
}) {
  return (
    <div
      className={cn(
        "group/cell relative flex size-full items-center border-border/40 border-r px-2",
        changed && "bg-warning/12",
        selected && "bg-primary/12",
        focused && "shadow-[inset_0_0_0_1.5px_var(--primary)]",
      )}
    >
      <span className={cn("min-w-0 flex-1 truncate", isNumericType(type) && "text-right tabular-nums")}>
        <CellText type={type} value={value} />
      </span>
      {onFollow ? (
        <button
          aria-label="Open the row this points to"
          className="absolute right-1 hidden size-5 items-center justify-center rounded bg-popover text-muted-foreground shadow-xs hover:text-foreground group-hover/cell:flex"
          tabIndex={-1}
          title="Open the row this points to"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onFollow();
          }}
          onDoubleClick={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <ArrowUpRightIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export type EditEnd = "stay" | "down" | "right" | "left";

/** `typed`: the character that started the edit, which replaces what was there. */
export function CellInput({
  value,
  typed,
  onCommit,
  onCancel,
}: {
  value: CellValue;
  typed: string | null;
  onCommit: (value: CellValue, then: EditEnd) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<CellValue>(typed ?? value);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    if (typed === null) input.current?.select();
  }, [typed]);

  // Leaving the input by key also blurs it: only the first of the two counts.
  const finish = (action: () => void) => {
    if (done.current) return;
    done.current = true;
    action();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") finish(onCancel);
    else if (event.key === "Enter") finish(() => onCommit(draft, "down"));
    else if (event.key === "Tab") {
      event.preventDefault();
      finish(() => onCommit(draft, event.shiftKey ? "left" : "right"));
    }
  };
  return (
    <input
      ref={input}
      autoFocus
      aria-label="Cell value"
      className="size-full bg-background px-2 text-foreground shadow-[inset_0_0_0_1.5px_var(--primary)] outline-none placeholder:text-muted-foreground/45 placeholder:italic"
      placeholder={draft === null ? "NULL" : draft === undefined ? "default" : ""}
      spellCheck={false}
      // Untouched it stays NULL; only typing makes it text.
      value={draft ?? ""}
      onBlur={() => finish(() => onCommit(draft, "stay"))}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={onKeyDown}
      onMouseDown={(event) => event.stopPropagation()}
    />
  );
}
