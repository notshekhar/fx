/** An explorer beside the open tab, or one at a time where both don't fit. */
import { type ReactNode, useRef } from "react";

import { useResizableWidth } from "~/hooks/useResizableWidth";

import { RightPanelResizeHandle } from "../preview/RightPanelResizeHandle";
import { useElementSize } from "./useElementSize";

/** Below this the explorer and a tab don't fit side by side. */
const NARROW_WIDTH = 520;

export interface ExplorerPlace {
  readonly narrow: boolean;
  /** Something was opened from the explorer: where it covers the tab, it makes way. */
  readonly onShown: () => void;
}

export function WorkbenchLayout({
  widthKey,
  explorerOpen,
  setExplorerOpen,
  explorer,
  children,
}: {
  /** Where the explorer's width is kept. */
  widthKey: string;
  explorerOpen: boolean;
  setExplorerOpen: (open: boolean) => void;
  explorer: (place: ExplorerPlace) => ReactNode;
  children: (place: ExplorerPlace) => ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const { width: panelWidth } = useElementSize(root);
  const { width, handlers } = useResizableWidth({ storageKey: widthKey, defaultWidth: 232, minWidth: 170, maxWidth: 420, edge: "right" });
  const narrow = panelWidth > 0 && panelWidth < NARROW_WIDTH;
  const place: ExplorerPlace = { narrow, onShown: () => narrow && setExplorerOpen(false) };
  return (
    <div ref={root} className="flex min-h-0 min-w-0 flex-1">
      {explorerOpen ? (
        <div className="relative flex min-h-0 shrink-0 flex-col border-border/60 border-r" style={{ width: narrow ? "100%" : width }}>
          {explorer(place)}
          {narrow ? null : <RightPanelResizeHandle className="-right-1 left-auto" handlers={handlers} />}
        </div>
      ) : null}
      {narrow && explorerOpen ? null : <div className="flex min-w-0 flex-1 flex-col">{children(place)}</div>}
    </div>
  );
}
