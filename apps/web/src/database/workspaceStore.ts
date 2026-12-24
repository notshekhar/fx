/**
 * What is open in the database panel: its tabs, what the explorer shows and
 * the queries run before. One workspace for every thread, kept across reloads,
 * because the databases don't belong to a thread either. They do belong to a
 * machine: each has a workspace of its own, there again when oren is back on it.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { keepPerMachine, perMachineStorage } from "~/loop/perMachineStore";

export interface QueryTab {
  readonly id: string;
  readonly kind: "query";
  readonly connectionId: string;
  readonly title: string;
  readonly sql: string;
}

export interface TableTab {
  readonly id: string;
  readonly kind: "table";
  readonly connectionId: string;
  readonly schema: string;
  readonly table: string;
  /** Shown to look at: the next table opened takes this tab's place. */
  readonly preview: boolean;
}

export type WorkspaceTab = QueryTab | TableTab;

export interface TableRef {
  readonly connectionId: string;
  readonly schema: string;
  readonly table: string;
}

interface WorkspaceState {
  tabs: readonly WorkspaceTab[];
  activeTabId: string | null;
  explorerOpen: boolean;
  /** Explorer rows that are open, by their key (explorerRows.ts). */
  expanded: readonly string[];
  /** Newest first, by connection. */
  history: Readonly<Record<string, readonly string[]>>;
  /** Opens a query tab and returns its id. */
  openQuery: (connectionId: string, sql?: string) => string;
  /** Shows a table, in the tab it already has or the preview one. Returns the tab's id. */
  openTable: (table: TableRef, keep: boolean) => string;
  /** The person is working in it: a later table opens beside it. */
  keepTable: (tabId: string) => void;
  updateQuery: (tabId: string, change: Partial<Pick<QueryTab, "sql" | "connectionId">>) => void;
  activate: (tabId: string) => void;
  closeTabs: (tabIds: readonly string[]) => void;
  setExplorerOpen: (open: boolean) => void;
  setExpanded: (key: string, open: boolean) => void;
  remember: (connectionId: string, sql: string) => void;
  /** Drops what belongs to connections that were removed. */
  keepConnections: (connectionIds: readonly string[]) => void;
}

const HISTORY_LENGTH = 100;
/** A pasted dump is not worth remembering, and local storage is small. */
const HISTORY_CHARS = 20_000;

function nextQueryTitle(tabs: readonly WorkspaceTab[]): string {
  const taken = new Set(tabs.flatMap((tab) => (tab.kind === "query" ? [tab.title] : [])));
  let number = 1;
  while (taken.has(`Query ${number}`)) number += 1;
  return `Query ${number}`;
}

const isSameTable = (tab: WorkspaceTab, table: TableRef) =>
  tab.kind === "table" && tab.connectionId === table.connectionId && tab.schema === table.schema && tab.table === table.table;

/** Puts the new tab where the preview one is, or at the end. */
function withTable(tabs: readonly WorkspaceTab[], tab: TableTab): WorkspaceTab[] {
  const preview = tabs.findIndex((entry) => entry.kind === "table" && entry.preview);
  return preview < 0 ? [...tabs, tab] : tabs.with(preview, tab);
}

/** The tab to show once `closed` are gone: the nearest one left of the active, else right of it. */
function activeAfterClose(tabs: readonly WorkspaceTab[], activeTabId: string | null, closed: ReadonlySet<string>): string | null {
  if (activeTabId === null || !closed.has(activeTabId)) return activeTabId;
  const at = tabs.findIndex((tab) => tab.id === activeTabId);
  const left = tabs.slice(0, at).findLast((tab) => !closed.has(tab.id));
  return (left ?? tabs.slice(at).find((tab) => !closed.has(tab.id)))?.id ?? null;
}

function withoutTabs(state: WorkspaceState, closed: ReadonlySet<string>) {
  return {
    tabs: state.tabs.filter((tab) => !closed.has(tab.id)),
    activeTabId: activeAfterClose(state.tabs, state.activeTabId, closed),
  };
}

type Workspace = Pick<WorkspaceState, "tabs" | "activeTabId" | "explorerOpen" | "expanded" | "history">;

const NEW_WORKSPACE: Workspace = { tabs: [], activeTabId: null, explorerOpen: true, expanded: [], history: {} };

const STORAGE_NAME = "oren:database-panel:v1";

export const useDatabaseWorkspace = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      ...NEW_WORKSPACE,
      openQuery: (connectionId, sql = "") => {
        const id = crypto.randomUUID();
        set(({ tabs }) => ({ tabs: [...tabs, { id, kind: "query", connectionId, title: nextQueryTitle(tabs), sql }], activeTabId: id }));
        return id;
      },
      openTable: (table, keep) => {
        const existing = get().tabs.find((tab) => isSameTable(tab, table));
        if (existing) {
          set({ activeTabId: existing.id });
          if (keep) get().keepTable(existing.id);
          return existing.id;
        }
        const id = crypto.randomUUID();
        set(({ tabs }) => ({ tabs: withTable(tabs, { id, kind: "table", ...table, preview: !keep }), activeTabId: id }));
        return id;
      },
      keepTable: (tabId) =>
        set(({ tabs }) => ({ tabs: tabs.map((tab) => (tab.id === tabId && tab.kind === "table" ? { ...tab, preview: false } : tab)) })),
      updateQuery: (tabId, change) =>
        set(({ tabs }) => ({ tabs: tabs.map((tab) => (tab.id === tabId && tab.kind === "query" ? { ...tab, ...change } : tab)) })),
      activate: (tabId) => set({ activeTabId: tabId }),
      closeTabs: (tabIds) => set((state) => withoutTabs(state, new Set(tabIds))),
      setExplorerOpen: (explorerOpen) => set({ explorerOpen }),
      setExpanded: (key, open) =>
        set(({ expanded }) => ({ expanded: open ? [...expanded.filter((entry) => entry !== key), key] : expanded.filter((entry) => entry !== key) })),
      remember: (connectionId, sql) =>
        set(({ history }) => {
          if (sql.length > HISTORY_CHARS) return {};
          const before = (history[connectionId] ?? []).filter((entry) => entry !== sql);
          return { history: { ...history, [connectionId]: [sql, ...before].slice(0, HISTORY_LENGTH) } };
        }),
      keepConnections: (connectionIds) =>
        set((state) => {
          const known = new Set(connectionIds);
          const orphans = state.tabs.filter((tab) => !known.has(tab.connectionId)).map((tab) => tab.id);
          const history = Object.fromEntries(Object.entries(state.history).filter(([id]) => known.has(id)));
          return { ...withoutTabs(state, new Set(orphans)), history };
        }),
    }),
    {
      ...perMachineStorage<Workspace>(STORAGE_NAME),
      version: 1,
      partialize: ({ tabs, activeTabId, explorerOpen, expanded, history }): Workspace => ({ tabs, activeTabId, explorerOpen, expanded, history }),
    },
  ),
);

const workspacesAway = keepPerMachine(useDatabaseWorkspace, { baseName: STORAGE_NAME, fresh: NEW_WORKSPACE });

/** Every tab still open, on any machine: what is typed or loaded in them is kept. */
export function openTabIds(): string[] {
  return [useDatabaseWorkspace.getState(), ...workspacesAway()].flatMap(({ tabs }) => tabs.map(({ id }) => id));
}
