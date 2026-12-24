/**
 * The API right-panel tab: collections of requests kept as files with the
 * project, sending them, running them as tests, and mocking their server.
 */
import type { Collection } from "@oren/api-client";
import { PlusIcon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { onApiNews } from "~/api/client";
import { useCollections } from "~/api/collections";
import { documents, isUnsaved, rereadDocument } from "~/api/documents";
import { forgetClosedTabs } from "~/api/perTab";
import { stopRun } from "~/api/runs";
import { cancelSend } from "~/api/sends";
import { disconnectSocket, isLive, sockets } from "~/api/sockets";
import { type ApiTab, NEW_WORKSPACE, useApiWorkspaces, workspaceActions } from "~/api/workspaceStore";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Centered } from "../workbench/Centered";
import { type Question, QuestionDialog } from "../workbench/QuestionDialog";
import { hasMod } from "../workbench/shortcutLabel";
import { WorkbenchLayout } from "../workbench/WorkbenchLayout";
import { CollectionDialogs, NoCollections } from "./CollectionDialogs";
import { EnvironmentTab } from "./EnvironmentTab";
import { Explorer } from "./Explorer";
import { NewRequestItems } from "./ExplorerMenu";
import { HistoryTab } from "./HistoryTab";
import { MockTab } from "./MockTab";
import { type ApiDialog, ApiPanelContext, type ApiPanelState, useApiPanel, useCollection } from "./panelContext";
import { PanelTabs } from "./PanelTabs";
import { RequestTab } from "./RequestTab";
import { RunnerTab } from "./RunnerTab";
import { ScopeTab } from "./ScopeTab";
import { useFileActions } from "./useFileActions";

function CollectionTabBody({ tab, collection }: { tab: Exclude<ApiTab, { kind: "history" }>; collection: Collection }): ReactNode {
  switch (tab.kind) {
    case "request":
      return <RequestTab collection={collection} tab={tab} />;
    case "environment":
      return <EnvironmentTab collection={collection} tab={tab} />;
    case "scope":
      return <ScopeTab collection={collection} tab={tab} />;
    case "runner":
      return <RunnerTab collection={collection} tab={tab} />;
    case "mock":
      return <MockTab collection={collection} />;
  }
}

function TabBody({ tab }: { tab: ApiTab }) {
  const collection = useCollection("root" in tab ? tab.root : "");
  if (tab.kind === "history") return <HistoryTab tabId={tab.id} />;
  return collection ? <CollectionTabBody collection={collection} tab={tab} /> : null;
}

/** New requests go beside the one on screen, else into the first collection. */
function NewButton({ tab, onShown }: { tab: ApiTab | null; onShown: () => void }) {
  const { collections, openDialog } = useApiPanel();
  const { createRequest } = useFileActions();
  const root = tab && "root" in tab ? tab.root : collections[0]!.root;
  const dir = tab?.kind === "request" ? tab.path.replace(/[\\/][^\\/]+$/, "") : tab?.kind === "scope" ? tab.path : root;
  return (
    <Menu>
      <MenuTrigger render={<Button aria-label="New request" className="shrink-0 text-muted-foreground hover:text-foreground" size="icon-xs" variant="ghost" />}>
        <PlusIcon />
      </MenuTrigger>
      <MenuPopup align="start">
        <NewRequestItems onPick={(type) => (onShown(), void createRequest(root, dir, { type }))} />
        <MenuSeparator />
        <MenuItem onClick={() => openDialog({ kind: "curl", root, dir })}>Import cURL…</MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/** What closing a tab would lose, or null. */
function lossOf(tabId: string): string | null {
  if (isUnsaved(documents.get(tabId))) return "Its changes aren't saved yet. They are lost.";
  return isLive(sockets.get(tabId)) ? "Its connection is still open. It is closed." : null;
}

function useClosing() {
  const { ask, workspace } = useApiPanel();
  return (tabId: string) => {
    const close = () => {
      cancelSend(tabId);
      disconnectSocket(tabId);
      stopRun(tabId);
      workspace.closeTab(tabId);
    };
    const loss = lossOf(tabId);
    if (loss) ask({ title: "Close this tab?", body: loss, action: "Close it", onConfirm: close });
    else close();
  };
}

function Workspace() {
  const { project, collections, workspace } = useApiPanel();
  const current = useApiWorkspaces(({ projects }) => projects[project]) ?? NEW_WORKSPACE;
  const searchBox = useRef<HTMLInputElement>(null);
  const close = useClosing();
  const { tabs, activeTabId, explorerOpen } = current;
  const active = tabs.find(({ id }) => id === activeTabId) ?? null;

  useEffect(forgetClosedTabs, [tabs]);
  useEffect(() => {
    workspace.keepCollections(collections.map(({ root }) => root));
  }, [collections, workspace]);

  const findRequest = (event: KeyboardEvent) => {
    if (event.key !== "p" || !hasMod(event) || event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    workspace.setExplorerOpen(true);
    // The explorer may only now be drawn.
    requestAnimationFrame(() => searchBox.current?.focus());
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-1" onKeyDownCapture={findRequest}>
      <WorkbenchLayout
        explorer={({ onShown }) => <Explorer current={current} searchBox={searchBox} onHide={() => workspace.setExplorerOpen(false)} onShown={onShown} />}
        explorerOpen={explorerOpen}
        setExplorerOpen={workspace.setExplorerOpen}
        widthKey="oren:api-explorer-width"
      >
        {({ onShown }) => (
          <>
            <PanelTabs after={<NewButton tab={active} onShown={onShown} />} current={current} onClose={close} />
            {active ? <TabBody key={active.id} tab={active} /> : <Centered>Pick a request, or make one with +.</Centered>}
          </>
        )}
      </WorkbenchLayout>
    </div>
  );
}

/** Open tabs follow their files. */
function useFollowedFiles(): void {
  useEffect(
    () =>
      onApiNews("changed", ({ root }) => {
        for (const [tabId, document] of Object.entries(documents.all())) if (document.root === root) rereadDocument(tabId);
      }),
    [],
  );
}

/** Esc and ⌘↵ mean something here; past the panel they would stop or send the agent's turn. */
function keepKeys(event: KeyboardEvent): void {
  if (event.key === "Escape" || event.key === "Enter") event.stopPropagation();
}

export function ApiPanel({ project }: { project: string }) {
  const { collections, error, reload } = useCollections(project);
  const [question, setQuestion] = useState<Question | null>(null);
  const [asking, setAsking] = useState(false);
  const [dialog, setDialog] = useState<ApiDialog | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const workspace = useMemo(() => workspaceActions(project), [project]);
  useFollowedFiles();

  const state = useMemo<ApiPanelState>(
    () => ({
      project,
      collections: collections ?? [],
      reload,
      workspace,
      ask: (next) => {
        setQuestion(next);
        setAsking(true);
      },
      openDialog: (next) => {
        setDialog(next);
        setDialogOpen(true);
      },
    }),
    [project, collections, reload, workspace],
  );
  return (
    <ApiPanelContext value={state}>
      <div className="flex min-h-0 flex-1 flex-col bg-background" data-workbench onKeyDown={keepKeys}>
        {error ? <Centered>Couldn't read the collections: {error}</Centered> : null}
        {!error && collections?.length === 0 ? <NoCollections /> : null}
        {!error && collections && collections.length > 0 ? <Workspace /> : null}
      </div>
      <CollectionDialogs dialog={dialog} open={dialogOpen} onClose={() => setDialogOpen(false)} />
      <QuestionDialog open={asking} question={question} onClose={() => setAsking(false)} />
    </ApiPanelContext>
  );
}
