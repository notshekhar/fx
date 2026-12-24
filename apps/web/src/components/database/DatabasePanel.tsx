/**
 * The Database right-panel tab: browse and edit tables, and run any SQL the
 * connection's login may. Agents never come through here; theirs is the
 * read-only `sql` tool.
 */
import { DatabaseIcon, PlusIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { forgetRun, queryRunOf } from "~/database/queryRuns";
import { ensureSchema, forgetSchema, refreshSchema, tableIn, useSchema } from "~/database/schemaStore";
import { countEdits } from "~/database/tableEdits";
import { keepTableTabs, tableTabOf } from "~/database/tableTabs";
import { openTabIds, type TableTab as TableTabData, useDatabaseWorkspace, type WorkspaceTab } from "~/database/workspaceStore";
import { useResizableWidth } from "~/hooks/useResizableWidth";
import { type DatabaseConnection, useDatabases } from "~/loop/databases";

import { RightPanelResizeHandle } from "../preview/RightPanelResizeHandle";
import { DatabaseDialog } from "../settings/DatabaseDialog";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Explorer } from "./Explorer";
import { DatabasePanelContext, type DatabasePanelState, type Question, useDatabasePanel } from "./panelContext";
import { QueryTab } from "./QueryTab";
import { QuestionDialog } from "./QuestionDialog";
import { TableTab } from "./TableTab";
import { useElementSize } from "./useElementSize";
import { WorkspaceTabs } from "./WorkspaceTabs";

/** Below this the explorer and a table don't fit side by side, so one shows at a time. */
const NARROW_WIDTH = 520;

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-muted-foreground text-xs">{children}</div>;
}

function NoDatabases({ onAdd }: { onAdd: () => void }) {
  return (
    <Centered>
      <span className="flex size-11 items-center justify-center rounded-xl border border-border/60 bg-card text-foreground/80">
        <DatabaseIcon className="size-5" />
      </span>
      <div className="space-y-1">
        <p className="font-medium text-foreground text-sm">Connect a database</p>
        <p className="max-w-64 leading-relaxed">Browse tables, edit rows and run SQL on Postgres, MySQL, Redshift or a SQLite file. Agents can use it too.</p>
      </div>
      <Button size="sm" onClick={onAdd}>
        <PlusIcon className="size-3.5" />
        Add database
      </Button>
    </Centered>
  );
}

function StartHere({ onNewQuery }: { onNewQuery: () => void }) {
  return (
    <Centered>
      <p className="max-w-60 leading-relaxed">Pick a table to see its rows, or write a query.</p>
      <Button size="sm" variant="outline" onClick={onNewQuery}>
        New query
      </Button>
    </Centered>
  );
}

/** A table tab waits for the schema, and says so when the table is gone from it. */
function TableTabBody({ tab, connection }: { tab: TableTabData; connection: DatabaseConnection }) {
  const { schema, loading, error } = useSchema(connection.id);
  useEffect(() => ensureSchema(connection.id), [connection.id]);
  const table = tableIn(schema, tab);
  if (schema && table) return <TableTab connection={connection} schema={schema} tab={tab} table={table} />;
  if (loading || (!schema && !error)) {
    return (
      <Centered>
        <Spinner className="size-4" />
        Connecting to {connection.title}…
      </Centered>
    );
  }
  return (
    <Centered>
      <p className="max-w-72 select-text break-words">{error ?? `${tab.table} isn't in ${connection.title} any more.`}</p>
      <Button size="sm" variant="outline" onClick={() => void refreshSchema(connection.id)}>
        Try again
      </Button>
    </Centered>
  );
}

function TabBody({ tab }: { tab: WorkspaceTab }) {
  const { connections } = useDatabasePanel();
  const connection = connections.find(({ id }) => id === tab.connectionId);
  if (!connection) return null;
  // A query tab keeps its editor when it moves to another database.
  if (tab.kind === "query") return <QueryTab key={tab.id} connection={connection} tab={tab} />;
  return <TableTabBody key={tab.id} connection={connection} tab={tab} />;
}

/** What closing a tab would lose, or null. */
function lossOf(tab: WorkspaceTab): string | null {
  if (tab.kind === "table") return countEdits(tableTabOf(tab.id).edits) > 0 ? "Its changes aren't saved yet. They are lost." : null;
  return queryRunOf(tab.id).transaction === "none" ? null : "Its transaction isn't committed yet. It is rolled back.";
}

function closeTab(tab: WorkspaceTab): void {
  useDatabaseWorkspace.getState().closeTabs([tab.id]);
  if (tab.kind === "query") forgetRun(tab.id);
}

function Workspace() {
  const { connections, ask } = useDatabasePanel();
  const { tabs, activeTabId, explorerOpen, setExplorerOpen, activate, keepTable, openQuery } = useDatabaseWorkspace();
  const root = useRef<HTMLDivElement>(null);
  const { width: panelWidth } = useElementSize(root);
  const { width, handlers } = useResizableWidth({ storageKey: "oren:database-explorer-width", defaultWidth: 232, minWidth: 170, maxWidth: 420, edge: "right" });
  const narrow = panelWidth > 0 && panelWidth < NARROW_WIDTH;
  const active = tabs.find(({ id }) => id === activeTabId) ?? null;

  useEffect(() => keepTableTabs(openTabIds()), [tabs]);

  const newQuery = () => {
    const connectionId = active?.connectionId ?? connections[0]!.id;
    ensureSchema(connectionId);
    openQuery(connectionId);
    if (narrow) setExplorerOpen(false);
  };
  const close = (tab: WorkspaceTab) => {
    const loss = lossOf(tab);
    if (!loss) return closeTab(tab);
    ask({ title: `Close ${tab.kind === "query" ? tab.title : tab.table}?`, body: loss, action: "Close it", onConfirm: () => closeTab(tab) });
  };
  return (
    <div ref={root} className="flex min-h-0 flex-1">
      {explorerOpen ? (
        <div className="relative flex min-h-0 shrink-0 flex-col border-border/60 border-r" style={{ width: narrow ? "100%" : width }}>
          <Explorer onHide={() => setExplorerOpen(false)} onShown={() => narrow && setExplorerOpen(false)} />
          {narrow ? null : <RightPanelResizeHandle className="-right-1 left-auto" handlers={handlers} />}
        </div>
      ) : null}
      {narrow && explorerOpen ? null : (
        <div className="flex min-w-0 flex-1 flex-col">
          <WorkspaceTabs
            activeTabId={activeTabId}
            explorerOpen={explorerOpen}
            tabs={tabs}
            onActivate={activate}
            onClose={close}
            onKeep={keepTable}
            onNewQuery={newQuery}
            onShowExplorer={() => setExplorerOpen(true)}
          />
          {active ? <TabBody tab={active} /> : <StartHere onNewQuery={newQuery} />}
        </div>
      )}
    </div>
  );
}

/** Tabs of removed connections go, and the open part of the explorer reads its schemas. */
function useTidyWorkspace(connections: readonly DatabaseConnection[] | null): void {
  useEffect(() => {
    if (!connections) return;
    const { keepConnections, expanded, setExpanded } = useDatabaseWorkspace.getState();
    keepConnections(connections.map(({ id }) => id));
    // With one database there is nothing to choose: open it.
    if (connections.length === 1 && expanded.length === 0) setExpanded(connections[0]!.id, true);
    const open = useDatabaseWorkspace.getState().expanded;
    for (const { id } of connections) if (open.includes(id)) ensureSchema(id);
  }, [connections]);
}

/** Esc and ⌘↵ mean something here; past the panel they would stop or send the agent's turn. */
function keepKeys(event: KeyboardEvent): void {
  if (event.key === "Escape" || event.key === "Enter") event.stopPropagation();
}

export function DatabasePanel() {
  const { connections, error, reload } = useDatabases();
  const [question, setQuestion] = useState<Question | null>(null);
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState<DatabaseConnection | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  useTidyWorkspace(connections);

  const state = useMemo<DatabasePanelState>(
    () => ({
      connections: connections ?? [],
      ask: (next) => {
        setQuestion(next);
        setAsking(true);
      },
      editConnection: (connection) => {
        setEditing(connection);
        setDialogOpen(true);
      },
    }),
    [connections],
  );
  const onSaved = () => {
    if (editing) {
      forgetSchema(editing.id);
      ensureSchema(editing.id);
    }
    void reload();
  };
  return (
    <DatabasePanelContext value={state}>
      <div className="flex min-h-0 flex-1 flex-col bg-background" data-database-panel onKeyDown={keepKeys}>
        {error ? <Centered>Couldn't read the databases: {error}</Centered> : null}
        {connections?.length === 0 ? <NoDatabases onAdd={() => state.editConnection(null)} /> : null}
        {connections && connections.length > 0 ? <Workspace /> : null}
      </div>
      <DatabaseDialog connection={editing} open={dialogOpen} onOpenChange={setDialogOpen} onSaved={onSaved} />
      <QuestionDialog open={asking} question={question} onClose={() => setAsking(false)} />
    </DatabasePanelContext>
  );
}
