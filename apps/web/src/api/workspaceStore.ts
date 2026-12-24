/**
 * What is open in the API panel. Collections belong to a project, as artifacts
 * do, so each project has a workspace of its own, the same in all its threads;
 * and a project is on a machine, so each machine has its own set of them.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { keepPerMachine, perMachineStorage } from "~/loop/perMachineStore";

/** What a tab shows: a file, or something the whole collection or project has one of. */
export type TabTarget =
  | { readonly kind: "request" | "environment"; readonly root: string; readonly path: string }
  /** The settings of a collection (its root) or a folder. */
  | { readonly kind: "scope"; readonly root: string; readonly path: string }
  /** Runs what is in a folder, or the whole collection. */
  | { readonly kind: "runner"; readonly root: string; readonly path: string }
  | { readonly kind: "mock"; readonly root: string }
  | { readonly kind: "history" };

export type ApiTab = TabTarget & {
  readonly id: string;
  /** Shown to look at: the next request opened takes its place. */
  readonly preview: boolean;
};

export interface ApiWorkspace {
  readonly tabs: readonly ApiTab[];
  readonly activeTabId: string | null;
  readonly explorerOpen: boolean;
  /** Paths of the collections and folders that are open in the explorer. */
  readonly expanded: readonly string[];
}

interface WorkspacesState {
  readonly projects: Readonly<Record<string, ApiWorkspace>>;
}

const STORAGE_NAME = "oren:api-panel:v1";
const NO_WORKSPACES: WorkspacesState = { projects: {} };
export const NEW_WORKSPACE: ApiWorkspace = { tabs: [], activeTabId: null, explorerOpen: true, expanded: [] };

export const useApiWorkspaces = create<WorkspacesState>()(
  persist((): WorkspacesState => NO_WORKSPACES, { ...perMachineStorage<WorkspacesState>(STORAGE_NAME), version: 1 }),
);

const workspacesAway = keepPerMachine(useApiWorkspaces, { baseName: STORAGE_NAME, fresh: NO_WORKSPACES });

/** Every tab still open, in any project on any machine: what is typed or loaded in them is kept. */
export function openTabIds(): string[] {
  return [useApiWorkspaces.getState(), ...workspacesAway()].flatMap(({ projects }) => Object.values(projects).flatMap(({ tabs }) => tabs.map(({ id }) => id)));
}

const rootOfTab = (tab: TabTarget) => ("root" in tab ? tab.root : null);
const pathOfTab = (tab: TabTarget) => ("path" in tab ? tab.path : null);

function isSameTarget(a: TabTarget, b: TabTarget): boolean {
  return a.kind === b.kind && rootOfTab(a) === rootOfTab(b) && pathOfTab(a) === pathOfTab(b);
}

/** Whether `path` is `parent` or inside it, with either system's separator. */
export function isWithin(path: string, parent: string): boolean {
  return path === parent || path.startsWith(`${parent}/`) || path.startsWith(`${parent}\\`);
}

/** The tab to show once `closed` are gone: the nearest one left of the active, else right of it. */
function activeAfterClose(tabs: readonly ApiTab[], activeTabId: string | null, closed: ReadonlySet<string>): string | null {
  if (activeTabId === null || !closed.has(activeTabId)) return activeTabId;
  const at = tabs.findIndex(({ id }) => id === activeTabId);
  const left = tabs.slice(0, at).findLast(({ id }) => !closed.has(id));
  return (left ?? tabs.slice(at).find(({ id }) => !closed.has(id)))?.id ?? null;
}

function withoutTabs(workspace: ApiWorkspace, isClosed: (tab: ApiTab) => boolean): ApiWorkspace {
  const closed = new Set(workspace.tabs.filter(isClosed).map(({ id }) => id));
  if (closed.size === 0) return workspace;
  return { ...workspace, tabs: workspace.tabs.filter(({ id }) => !closed.has(id)), activeTabId: activeAfterClose(workspace.tabs, workspace.activeTabId, closed) };
}

function withTab(workspace: ApiWorkspace, target: TabTarget, keep: boolean): ApiWorkspace {
  const existing = workspace.tabs.find((tab) => isSameTarget(tab, target));
  if (existing) {
    const tabs = keep ? workspace.tabs.map((tab) => (tab === existing ? { ...tab, preview: false } : tab)) : workspace.tabs;
    return { ...workspace, tabs, activeTabId: existing.id };
  }
  const tab: ApiTab = { ...target, id: crypto.randomUUID(), preview: !keep };
  const preview = workspace.tabs.findIndex((entry) => entry.preview);
  return { ...workspace, tabs: preview < 0 ? [...workspace.tabs, tab] : workspace.tabs.with(preview, tab), activeTabId: tab.id };
}

/** Everything done to one project's workspace. */
export function workspaceActions(project: string) {
  const change = (next: (workspace: ApiWorkspace) => ApiWorkspace) =>
    useApiWorkspaces.setState(({ projects }) => ({ projects: { ...projects, [project]: next(projects[project] ?? NEW_WORKSPACE) } }));
  const changeTab = (tabId: string, next: (tab: ApiTab) => ApiTab) =>
    change((workspace) => ({ ...workspace, tabs: workspace.tabs.map((tab) => (tab.id === tabId ? next(tab) : tab)) }));
  return {
    /** Shows it in the tab it already has, else the preview one, else a new one. Answers that tab's id. */
    open: (target: TabTarget, keep: boolean): string => {
      change((workspace) => withTab(workspace, target, keep));
      return useApiWorkspaces.getState().projects[project]!.activeTabId!;
    },
    /** The person is working in it: what is opened later goes beside it. */
    keep: (tabId: string) => changeTab(tabId, (tab) => (tab.preview ? { ...tab, preview: false } : tab)),
    /** Its file has another name now. */
    movedTo: (tabId: string, path: string) => changeTab(tabId, (tab) => ("path" in tab && tab.path !== path ? { ...tab, path } : tab)),
    activate: (activeTabId: string) => change((workspace) => ({ ...workspace, activeTabId })),
    closeTab: (tabId: string) => change((workspace) => withoutTabs(workspace, ({ id }) => id === tabId)),
    /** For a file or folder that was removed. */
    closeWithin: (path: string) => change((workspace) => withoutTabs(workspace, (tab) => "path" in tab && isWithin(tab.path, path))),
    /** Drops the tabs of collections that aren't open in the project any more. */
    keepCollections: (roots: readonly string[]) =>
      change((workspace) => withoutTabs(workspace, (tab) => "root" in tab && !roots.includes(tab.root))),
    setExplorerOpen: (explorerOpen: boolean) => change((workspace) => ({ ...workspace, explorerOpen })),
    setExpanded: (paths: readonly string[], open: boolean) =>
      change((workspace) => {
        const others = workspace.expanded.filter((path) => !paths.includes(path));
        return { ...workspace, expanded: open ? [...others, ...paths] : others };
      }),
  };
}

export type WorkspaceActions = ReturnType<typeof workspaceActions>;
