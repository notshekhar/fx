/** The tabs open in a panel, with room for buttons on either side. */
import { XIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

import { cn } from "~/lib/utils";

import { wheelSideways } from "./wheelSideways";

export interface StripTab {
  readonly id: string;
  readonly title: string;
  readonly hint: string;
  readonly icon: ReactNode;
  /** Shown to look at: the next one opened takes its place. */
  readonly preview: boolean;
  /** Has changes that aren't saved. */
  readonly unsaved: boolean;
}

export function TabStrip({
  tabs,
  activeTabId,
  before,
  after,
  onActivate,
  onKeep,
  onClose,
}: {
  tabs: readonly StripTab[];
  activeTabId: string | null;
  before?: ReactNode;
  after?: ReactNode;
  onActivate: (tabId: string) => void;
  onKeep: (tabId: string) => void;
  onClose: (tabId: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector("[aria-selected='true']")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTabId]);
  return (
    <div className="surface-subheader gap-1 px-1.5">
      {before}
      <div ref={strip} className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]" role="tablist" onWheel={wheelSideways}>
        {tabs.map((tab) => {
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
              title={tab.hint}
              onAuxClick={(event) => event.button === 1 && onClose(tab.id)}
              onClick={() => onActivate(tab.id)}
              onDoubleClick={() => onKeep(tab.id)}
            >
              {tab.icon}
              <span className={cn("truncate", tab.preview && "italic")}>{tab.title}</span>
              <button
                aria-label={`Close ${tab.title}`}
                className="relative flex size-4 shrink-0 items-center justify-center rounded hover:bg-muted"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
              >
                {tab.unsaved ? <span aria-label="Not saved" className="absolute size-1.5 rounded-full bg-warning group-hover/tab:opacity-0" /> : null}
                <XIcon className={cn("size-3", (tab.unsaved || !active) && "opacity-0 group-hover/tab:opacity-100")} />
              </button>
            </div>
          );
        })}
      </div>
      {after}
    </div>
  );
}
