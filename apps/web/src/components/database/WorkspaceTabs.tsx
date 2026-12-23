/** The open queries and tables, as tabs. */
import { CodeXmlIcon, PanelLeftOpenIcon, PlusIcon, TableIcon, XIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { useRunningTabs } from "~/database/queryRuns";
import type { WorkspaceTab } from "~/database/workspaceStore";
import { cn } from "~/lib/utils";

import { Spinner } from "../ui/spinner";
import { IconButton } from "./IconButton";
import { useDatabasePanel } from "./panelContext";

const titleOf = (tab: WorkspaceTab) => (tab.kind === "query" ? tab.title : tab.table);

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
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector("[aria-selected='true']")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTabId]);
  return (
    <div className="surface-subheader gap-1 px-1.5">
      {explorerOpen ? null : (
        <IconButton label="Show the explorer" onClick={onShowExplorer}>
          <PanelLeftOpenIcon />
        </IconButton>
      )}
      <div ref={strip} className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]" role="tablist">
        {tabs.map((tab) => {
          const title = titleOf(tab);
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              aria-selected={active}
              className={cn(
                "group/tab flex h-7 max-w-44 shrink-0 cursor-pointer items-center gap-1.5 rounded-md pr-1 pl-2 text-xs",
                active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
              role="tab"
              title={`${title} · ${connections.find(({ id }) => id === tab.connectionId)?.title ?? ""}`}
              onAuxClick={(event) => event.button === 1 && onClose(tab)}
              onClick={() => onActivate(tab.id)}
              onDoubleClick={() => onKeep(tab.id)}
            >
              <TabIcon running={runs[tab.id]?.running ?? false} tab={tab} />
              <span className={cn("truncate", tab.kind === "table" && tab.preview && "italic")}>{title}</span>
              <button
                aria-label={`Close ${title}`}
                className={cn("flex size-4 shrink-0 items-center justify-center rounded hover:bg-muted", !active && "opacity-0 group-hover/tab:opacity-100")}
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab);
                }}
              >
                <XIcon className="size-3" />
              </button>
            </div>
          );
        })}
      </div>
      <IconButton label="New query" onClick={onNewQuery}>
        <PlusIcon />
      </IconButton>
    </div>
  );
}
