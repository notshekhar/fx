/** The databases, schemas, tables and columns, as one tree with a search over it. */
import { PanelLeftCloseIcon, PlusIcon, RefreshCwIcon, SearchIcon, XIcon } from "lucide-react";
import { type KeyboardEvent, useMemo, useRef, useState } from "react";

import { type ExplorerRow, explorerRows } from "~/database/explorerRows";
import { ensureSchema, refreshSchema, useAllSchemas } from "~/database/schemaStore";
import { sqlTableName } from "~/database/sqlNames";
import { useDatabaseWorkspace } from "~/database/workspaceStore";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { MenuItem, MenuSeparator } from "../ui/menu";
import { EXPLORER_ROW_HEIGHT, ExplorerRowView } from "./ExplorerRowView";
import { scrollToShow } from "./gridColumns";
import { IconButton } from "./IconButton";
import { useDatabasePanel } from "./panelContext";
import { type PointerAt, PointerMenu } from "./PointerMenu";
import { useElementSize } from "./useElementSize";

const OVERSCAN = 8;

const canOpen = (row: ExplorerRow) => row.kind === "connection" || row.kind === "schema" || row.kind === "table";

/** What clicks, keys and the menu do to a row. */
function useExplorerActions(onShown: () => void) {
  const { setExpanded, openTable, openQuery } = useDatabaseWorkspace.getState();
  const { connections } = useDatabasePanel();
  const toggle = (row: ExplorerRow) => {
    if (!canOpen(row)) return;
    const open = !("open" in row && row.open);
    if (row.kind === "connection" && open) ensureSchema(row.connectionId);
    setExpanded(row.key, open);
  };
  const show = (row: ExplorerRow, keep: boolean) => {
    if (row.kind !== "table" && row.kind !== "column") return toggle(row);
    openTable({ connectionId: row.connectionId, schema: row.table.schema, table: row.table.name }, keep);
    onShown();
  };
  const query = (connectionId: string, sql?: string) => {
    ensureSchema(connectionId);
    openQuery(connectionId, sql);
    onShown();
  };
  const connectionOf = (row: ExplorerRow) => connections.find(({ id }) => id === row.connectionId)!;
  return { toggle, show, query, connectionOf };
}

type ExplorerActions = ReturnType<typeof useExplorerActions>;

function RowMenu({ row, actions }: { row: ExplorerRow; actions: ExplorerActions }) {
  const { editConnection } = useDatabasePanel();
  const schemas = useAllSchemas();
  const connection = actions.connectionOf(row);
  if (row.kind === "table") {
    const name = sqlTableName(connection.type, row.table, schemas[row.connectionId]?.schema?.defaultSchema ?? null);
    return (
      <>
        <MenuItem onClick={() => actions.show(row, true)}>Open</MenuItem>
        <MenuItem onClick={() => actions.query(row.connectionId, `SELECT * FROM ${name}`)}>New query on it</MenuItem>
        <MenuSeparator />
        <MenuItem onClick={() => void writeTextToClipboard(name)}>Copy name</MenuItem>
      </>
    );
  }
  if (row.kind === "column") return <MenuItem onClick={() => void writeTextToClipboard(row.column.name)}>Copy name</MenuItem>;
  return (
    <>
      <MenuItem onClick={() => actions.query(row.connectionId)}>New query</MenuItem>
      <MenuItem onClick={() => void refreshSchema(row.connectionId)}>Refresh</MenuItem>
      <MenuSeparator />
      <MenuItem onClick={() => editConnection(connection)}>Edit connection…</MenuItem>
    </>
  );
}

function SearchBox({ value, onChange, onEnterList }: { value: string; onChange: (value: string) => void; onEnterList: () => void }) {
  return (
    <div className="relative mx-2 mb-1.5 shrink-0">
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground/70" />
      <input
        aria-label="Search tables and columns"
        className="h-7 w-full rounded-md border border-border/60 bg-background pr-6 pl-7 text-xs outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
        placeholder="Search tables and columns"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter") onEnterList();
          else if (event.key === "Escape") onChange("");
          else return;
          event.preventDefault();
        }}
      />
      {value ? (
        <button aria-label="Clear search" className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground hover:text-foreground" type="button" onClick={() => onChange("")}>
          <XIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/** The key of the row the open tab came from, so the tree shows where you are. */
function useShownTable(): string | null {
  return useDatabaseWorkspace(({ tabs, activeTabId }) => {
    const tab = tabs.find(({ id }) => id === activeTabId);
    return tab?.kind === "table" ? JSON.stringify([tab.connectionId, tab.schema, tab.table]) : null;
  });
}

export function Explorer({ onHide, onShown }: { onHide: () => void; onShown: () => void }) {
  const { connections, editConnection } = useDatabasePanel();
  const schemas = useAllSchemas();
  const expanded = useDatabaseWorkspace((state) => state.expanded);
  const shownTable = useShownTable();
  const actions = useExplorerActions(onShown);
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [menuAt, setMenuAt] = useState<(PointerAt & { readonly row: ExplorerRow }) | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const { height } = useElementSize(list);
  const rows = useMemo(() => explorerRows({ connections, schemas, expanded, search }), [connections, schemas, expanded, search]);

  const moveTo = (index: number) => {
    const row = rows[Math.max(0, Math.min(rows.length - 1, index))];
    const element = list.current;
    if (!row || !element) return;
    setCursor(row.key);
    element.scrollTop = scrollToShow(element.scrollTop, element.clientHeight, rows.indexOf(row) * EXPLORER_ROW_HEIGHT, EXPLORER_ROW_HEIGHT);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const at = rows.findIndex(({ key }) => key === cursor);
    const row = rows[at];
    const isOpen = row !== undefined && "open" in row && row.open;
    if (event.key === "ArrowDown") moveTo(at + 1);
    else if (event.key === "ArrowUp") moveTo(at - 1);
    else if (event.key === "ArrowRight" && row) isOpen || !canOpen(row) ? moveTo(at + 1) : actions.toggle(row);
    else if (event.key === "ArrowLeft" && row) isOpen ? actions.toggle(row) : moveTo(rows.slice(0, at).findLastIndex(({ depth }) => depth < row.depth));
    else if (event.key === "Enter" && row) actions.show(row, true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const first = Math.max(0, Math.floor(scrollTop / EXPLORER_ROW_HEIGHT) - OVERSCAN);
  const last = Math.ceil((scrollTop + height) / EXPLORER_ROW_HEIGHT) + OVERSCAN;
  const refreshAll = () => {
    for (const { id } of connections) if (schemas[id]) void refreshSchema(id);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card/50">
      <div className="flex h-10 shrink-0 items-center gap-0.5 pr-1.5 pl-3">
        <span className="min-w-0 flex-1 truncate font-medium text-foreground/90 text-xs">Databases</span>
        <IconButton label="Add a database" onClick={() => editConnection(null)}>
          <PlusIcon />
        </IconButton>
        <IconButton label="Refresh" onClick={refreshAll}>
          <RefreshCwIcon />
        </IconButton>
        <IconButton label="Hide the explorer" onClick={onHide}>
          <PanelLeftCloseIcon />
        </IconButton>
      </div>
      <SearchBox value={search} onChange={setSearch} onEnterList={() => (list.current?.focus(), moveTo(rows.findIndex(({ kind }) => kind === "table")))} />
      <div
        ref={list}
        aria-label="Databases"
        className="group/tree min-h-0 flex-1 overflow-auto overscroll-contain outline-none database-scroll"
        role="tree"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <div className="relative" style={{ height: rows.length * EXPLORER_ROW_HEIGHT + 8 }}>
          {rows.slice(first, last).map((row, offset) => (
            <ExplorerRowView
              key={row.key}
              current={row.key === cursor}
              row={row}
              shown={row.key === shownTable}
              top={(first + offset) * EXPLORER_ROW_HEIGHT}
              onMenu={(x, y) => setMenuAt({ x, y, row })}
              onOpen={(keep) => {
                setCursor(row.key);
                actions.show(row, keep);
              }}
              onQuery={() => actions.query(row.connectionId)}
              onToggle={() => actions.toggle(row)}
            />
          ))}
        </div>
      </div>
      <PointerMenu at={menuAt} onClose={() => setMenuAt(null)}>
        {menuAt ? <RowMenu actions={actions} row={menuAt.row} /> : null}
      </PointerMenu>
    </div>
  );
}
