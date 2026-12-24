/** The open requests and pages, as tabs. */
import type { Collection } from "@oren/api-client";
import { HistoryIcon, LayersIcon, PanelLeftOpenIcon, PlayIcon, RadioTowerIcon, SettingsIcon } from "lucide-react";
import type { ReactNode } from "react";

import { type Document, documents, isUnsaved } from "~/api/documents";
import { sends } from "~/api/sends";
import { isLive, sockets } from "~/api/sockets";
import { findNode } from "~/api/tree";
import type { ApiTab, ApiWorkspace } from "~/api/workspaceStore";

import { Spinner } from "../ui/spinner";
import { IconButton } from "../workbench/IconButton";
import { TabStrip } from "../workbench/TabStrip";
import { MethodTag } from "./ExplorerRowContent";
import { useApiPanel } from "./panelContext";

const ICON = "size-3.5 shrink-0";

const fileName = (path: string) => path.split(/[\\/]/).at(-1)!.replace(/\.(?:yml|yaml)$/, "");

function placeName(collection: Collection | undefined, path: string): string {
  if (!collection || path === collection.root) return collection?.name ?? fileName(path);
  return findNode(collection.nodes, path)?.name ?? fileName(path);
}

function titleOf(tab: ApiTab, collection: Collection | undefined, document: Document | undefined): string {
  switch (tab.kind) {
    case "request":
    case "environment":
    case "scope":
      return document?.draft?.name || placeName(collection, tab.path);
    case "runner":
      return `Run ${placeName(collection, tab.path)}`;
    case "mock":
      return "Mock server";
    case "history":
      return "History";
  }
}

function TabIcon({ tab, collection }: { tab: ApiTab; collection: Collection | undefined }): ReactNode {
  const document = documents.useTab(tab.id);
  const sending = sends.useTab(tab.id)?.sending ?? false;
  const live = isLive(sockets.useTab(tab.id));
  switch (tab.kind) {
    case "request": {
      if (sending) return <Spinner className="size-3 shrink-0" />;
      if (live) return <span aria-label="Connected" className="mx-0.5 size-2 shrink-0 rounded-full bg-success" />;
      const node = collection && findNode(collection.nodes, tab.path);
      const draft = document?.kind === "request" ? (document as Document<"request">).draft : null;
      const shown = draft ?? (node?.kind === "request" ? node : null);
      return shown ? <MethodTag method={shown.method} type={shown.type} /> : null;
    }
    case "environment":
      return <LayersIcon className={ICON} />;
    case "scope":
      return <SettingsIcon className={ICON} />;
    case "runner":
      return <PlayIcon className={ICON} />;
    case "mock":
      return <RadioTowerIcon className={ICON} />;
    case "history":
      return <HistoryIcon className={ICON} />;
  }
}

export function PanelTabs({ current, after, onClose }: { current: ApiWorkspace; after: ReactNode; onClose: (tabId: string) => void }) {
  const { collections, workspace } = useApiPanel();
  const loaded = documents.useAll();
  const shown = current.tabs.map((tab) => {
    const collection = "root" in tab ? collections.find(({ root }) => root === tab.root) : undefined;
    const title = titleOf(tab, collection, loaded[tab.id]);
    return {
      id: tab.id,
      title,
      hint: collection ? `${title} · ${collection.name}` : title,
      icon: <TabIcon collection={collection} tab={tab} />,
      preview: tab.preview,
      unsaved: isUnsaved(loaded[tab.id]),
    };
  });
  return (
    <TabStrip
      activeTabId={current.activeTabId}
      after={after}
      before={
        current.explorerOpen ? null : (
          <IconButton label="Show the explorer" onClick={() => workspace.setExplorerOpen(true)}>
            <PanelLeftOpenIcon />
          </IconButton>
        )
      }
      tabs={shown}
      onActivate={workspace.activate}
      onClose={onClose}
      onKeep={workspace.keep}
    />
  );
}
