/** The databases, schemas, tables and columns, as one tree with a search over it. */
import { PanelLeftCloseIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { type ExplorerRow, explorerRows } from "~/database/explorerRows";
import { ensureSchema, refreshSchema, useAllSchemas } from "~/database/schemaStore";
import { sqlTableName } from "~/database/sqlNames";
import { useDatabaseWorkspace } from "~/database/workspaceStore";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { MenuItem, MenuSeparator } from "../ui/menu";
import { IconButton } from "../workbench/IconButton";
import { type PointerAt, PointerMenu } from "../workbench/PointerMenu";
import { RowTree, type RowTreeHandle } from "../workbench/RowTree";
import { SearchBox } from "../workbench/SearchBox";
import { ExplorerRowContent } from "./ExplorerRowContent";
import { useDatabasePanel } from "./panelContext";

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
  const [menuAt, setMenuAt] = useState<(PointerAt & { readonly row: ExplorerRow }) | null>(null);
  const tree = useRef<RowTreeHandle<ExplorerRow>>(null);
  const rows = useMemo(() => explorerRows({ connections, schemas, expanded, search }), [connections, schemas, expanded, search]);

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
      <SearchBox
        className="mx-2 mb-1.5"
        label="Search tables and columns"
        value={search}
        onChange={setSearch}
        onEnterList={() => tree.current?.focusFirst(({ kind }) => kind === "table")}
      />
      <RowTree
        ref={tree}
        keepsOpen={({ kind }) => kind === "table"}
        label="Databases"
        renderRow={(row) => <ExplorerRowContent row={row} onQuery={() => actions.query(row.connectionId)} />}
        rows={rows}
        shownKey={shownTable}
        onMenu={(row, x, y) => setMenuAt({ x, y, row })}
        onOpen={actions.show}
        onToggle={actions.toggle}
      />
      <PointerMenu at={menuAt} onClose={() => setMenuAt(null)}>
        {menuAt ? <RowMenu actions={actions} row={menuAt.row} /> : null}
      </PointerMenu>
    </div>
  );
}
