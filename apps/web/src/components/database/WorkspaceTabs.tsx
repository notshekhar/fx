/** The open queries and tables, as tabs. */
import { CodeXmlIcon, PanelLeftOpenIcon, PlusIcon, TableIcon } from "lucide-react";

import { useRunningTabs } from "~/database/queryRuns";
import type { WorkspaceTab } from "~/database/workspaceStore";
import { cn } from "~/lib/utils";

import { Spinner } from "../ui/spinner";
import { IconButton } from "../workbench/IconButton";
import { TabStrip } from "../workbench/TabStrip";
import { useDatabasePanel } from "./panelContext";

function TabIcon({ tab, running }: { tab: WorkspaceTab; running: boolean }) {
  if (running) return <Spinner className="size-3 shrink-0" />;
  const Icon = tab.kind === "query" ? CodeXmlIcon : TableIcon;
  return <Icon className={cn("size-3.5 shrink-0", tab.kind === "table" && "text-chip-blue-foreground")} />;
}

export function WorkspaceTabs({
  tabs,
  activeTabId,
  explorerOpen,
  onShowExplorer,
  onActivate,
  onKeep,
  onClose,
  onNewQuery,
}: {
  tabs: readonly WorkspaceTab[];
  activeTabId: string | null;
  explorerOpen: boolean;
  onShowExplorer: () => void;
  onActivate: (tabId: string) => void;
  onKeep: (tabId: string) => void;
  onClose: (tab: WorkspaceTab) => void;
  onNewQuery: () => void;
}) {
  const { connections } = useDatabasePanel();
  const runs = useRunningTabs();
  const shown = tabs.map((tab) => {
    const title = tab.kind === "query" ? tab.title : tab.table;
    return {
      id: tab.id,
      title,
      hint: `${title} · ${connections.find(({ id }) => id === tab.connectionId)?.title ?? ""}`,
      icon: <TabIcon running={runs[tab.id]?.running ?? false} tab={tab} />,
      preview: tab.kind === "table" && tab.preview,
      unsaved: false,
    };
  });
  return (
    <TabStrip
      activeTabId={activeTabId}
      after={
        <IconButton label="New query" onClick={onNewQuery}>
          <PlusIcon />
        </IconButton>
      }
      before={
        explorerOpen ? null : (
          <IconButton label="Show the explorer" onClick={onShowExplorer}>
            <PanelLeftOpenIcon />
          </IconButton>
        )
      }
      tabs={shown}
      onActivate={onActivate}
      onClose={(tabId) => onClose(tabs.find(({ id }) => id === tabId)!)}
      onKeep={onKeep}
    />
  );
}
