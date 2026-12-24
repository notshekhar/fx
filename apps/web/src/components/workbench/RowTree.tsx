/** A tree drawn from flat rows. Only the ones on screen exist, so thousands are fine; arrow keys move, open and close. */
import { ChevronRightIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type Ref, useImperativeHandle, useRef, useState } from "react";

import { cn } from "~/lib/utils";

import { scrollToShow } from "./scrollToShow";
import { useElementSize } from "./useElementSize";

export const TREE_ROW_HEIGHT = 26;
const OVERSCAN = 8;
const INDENT = 13;

export interface TreeRow {
  readonly key: string;
  readonly depth: number;
  /** Only on rows that can be opened. */
  readonly open?: boolean;
  /** Text that can't be picked. */
  readonly inert?: boolean;
}

export interface RowTreeHandle<Row> {
  /** Puts the keyboard on the first row `matches` finds. */
  focusFirst: (matches: (row: Row) => boolean) => void;
}

interface RowTreeProps<Row extends TreeRow> {
  readonly ref?: Ref<RowTreeHandle<Row>>;
  readonly label: string;
  readonly rows: readonly Row[];
  /** The row whose content is on screen elsewhere. */
  readonly shownKey?: string | null;
  readonly renderRow: (row: Row) => ReactNode;
  readonly onToggle: (row: Row) => void;
  /** `keep`: with a double click or Enter, to stay rather than to look at. */
  readonly onOpen: (row: Row, keep: boolean) => void;
  /** Whether a double click opens the row to stay; on others the two clicks before it have done their work. */
  readonly keepsOpen: (row: Row) => boolean;
  readonly onMenu?: (row: Row, x: number, y: number) => void;
}

const canOpen = (row: TreeRow) => row.open !== undefined;

function useTreeKeys<Row extends TreeRow>({ ref, rows, onToggle, onOpen }: RowTreeProps<Row>) {
  const [cursor, setCursor] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const moveTo = (index: number) => {
    const at = Math.max(0, Math.min(rows.length - 1, index));
    const element = list.current;
    if (!rows[at] || !element) return;
    setCursor(rows[at].key);
    element.scrollTop = scrollToShow(element.scrollTop, element.clientHeight, at * TREE_ROW_HEIGHT, TREE_ROW_HEIGHT);
  };
  useImperativeHandle(ref, () => ({
    focusFirst: (matches) => {
      list.current?.focus();
      moveTo(rows.findIndex(matches));
    },
  }));
  const onKeyDown = (event: KeyboardEvent) => {
    const at = rows.findIndex(({ key }) => key === cursor);
    const row = rows[at];
    if (event.key === "ArrowDown") moveTo(at + 1);
    else if (event.key === "ArrowUp") moveTo(at - 1);
    else if (event.key === "ArrowRight" && row) row.open || !canOpen(row) ? moveTo(at + 1) : onToggle(row);
    else if (event.key === "ArrowLeft" && row) row.open ? onToggle(row) : moveTo(rows.slice(0, at).findLastIndex(({ depth }) => depth < row.depth));
    else if (event.key === "Enter" && row) onOpen(row, true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return { cursor, setCursor, list, onKeyDown };
}

function RowView<Row extends TreeRow>({ row, top, current, tree, onPick }: { row: Row; top: number; current: boolean; tree: RowTreeProps<Row>; onPick: () => void }) {
  const shown = row.key === tree.shownKey;
  return (
    <div
      aria-expanded={row.open}
      aria-level={row.depth + 1}
      aria-selected={shown}
      className={cn(
        "group/row absolute inset-x-1 flex items-center gap-1.5 rounded-md pr-2 text-[12.5px]",
        !row.inert && "cursor-pointer hover:bg-accent/60",
        shown && "bg-accent text-accent-foreground",
        current && "group-focus/tree:ring-1 group-focus/tree:ring-primary/60 group-focus/tree:ring-inset",
      )}
      role="treeitem"
      style={{ top, height: TREE_ROW_HEIGHT, paddingLeft: 4 + row.depth * INDENT }}
      onClick={() => {
        if (row.inert) return;
        onPick();
        tree.onOpen(row, false);
      }}
      onContextMenu={(event) => {
        if (row.inert || !tree.onMenu) return;
        event.preventDefault();
        tree.onMenu(row, event.clientX, event.clientY);
      }}
      onDoubleClick={() => tree.keepsOpen(row) && tree.onOpen(row, true)}
    >
      {canOpen(row) ? (
        <button
          aria-label={row.open ? "Close" : "Open"}
          className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground/70 hover:text-foreground"
          tabIndex={-1}
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            tree.onToggle(row);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <ChevronRightIcon className={cn("size-3.5 transition-transform", row.open && "rotate-90")} />
        </button>
      ) : (
        <span className="w-4 shrink-0" />
      )}
      {tree.renderRow(row)}
    </div>
  );
}

export function RowTree<Row extends TreeRow>(props: RowTreeProps<Row>) {
  const { label, rows } = props;
  const { cursor, setCursor, list, onKeyDown } = useTreeKeys(props);
  const [scrollTop, setScrollTop] = useState(0);
  const { height } = useElementSize(list);
  const first = Math.max(0, Math.floor(scrollTop / TREE_ROW_HEIGHT) - OVERSCAN);
  const last = Math.ceil((scrollTop + height) / TREE_ROW_HEIGHT) + OVERSCAN;
  return (
    <div
      ref={list}
      aria-label={label}
      className="group/tree min-h-0 flex-1 overflow-auto overscroll-contain outline-none database-scroll"
      role="tree"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <div className="relative" style={{ height: rows.length * TREE_ROW_HEIGHT + 8 }}>
        {rows.slice(first, last).map((row, offset) => (
          <RowView
            key={row.key}
            current={row.key === cursor}
            row={row}
            top={(first + offset) * TREE_ROW_HEIGHT}
            tree={props}
            onPick={() => setCursor(row.key)}
          />
        ))}
      </div>
    </div>
  );
}
