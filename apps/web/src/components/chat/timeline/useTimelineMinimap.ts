import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";
import {
  type MinimapPlace,
  resolveTimelineMinimapHasPersistentGutter,
  resolveTimelineMinimapHitStripWidth,
} from "./minimapGeometry";
import { deriveTimelineMinimapItems, type TimelineMinimapItem } from "./minimapItems";
import type { MessagesTimelineRow } from "./rowTypes";
import type { MessagesTimelineProps } from "./timelineProps";

/** The minimap's marks, and which of them the reader is at. */
export function useTimelineMinimapState(
  listRef: RefObject<LegendListRef | null>,
  rows: MessagesTimelineRow[],
) {
  const [place, setPlace] = useState<MinimapPlace | null>(null);
  const items = useMemo(() => deriveTimelineMinimapItems(rows), [rows]);
  const scrollNode = useCallback(() => {
    const node = listRef.current?.getScrollableNode?.();
    return node instanceof HTMLElement ? node : null;
  }, [listRef]);
  return { place, setPlace, items, scrollNode };
}

export type TimelineMinimapState = ReturnType<typeof useTimelineMinimapState>;

/** How far below the canvas's top a prompt gone to lands. */
const PROMPT_VIEW_OFFSET = 24;

/** Leaves the live end and brings a prompt to the top of the conversation. */
export function useGoToPrompt({
  listRef,
  onManualNavigation,
}: Pick<MessagesTimelineProps, "listRef" | "onManualNavigation">) {
  return useCallback(
    (item: TimelineMinimapItem, animated: boolean) => {
      onManualNavigation();
      void listRef.current?.scrollToIndex({ index: item.rowIndex, animated, viewOffset: PROMPT_VIEW_OFFSET });
    },
    [listRef, onManualNavigation],
  );
}

/** The room the minimap has beside the reading column, kept up with the viewport's size. */
export function useMinimapGutter(timelineViewportElement: HTMLElement | null, rowCount: number) {
  const [hasPersistentGutter, setHasPersistentGutter] = useState(false);
  const [hitStripWidth, setHitStripWidth] = useState(0);
  const [canvasHeight, setCanvasHeight] = useState(0);
  useEffect(() => {
    if (!timelineViewportElement) {
      return;
    }

    const measure = () => {
      const viewportWidth = timelineViewportElement.getBoundingClientRect().width;
      const nextHasPersistentGutter = resolveTimelineMinimapHasPersistentGutter(viewportWidth);
      setHasPersistentGutter((current) =>
        current === nextHasPersistentGutter ? current : nextHasPersistentGutter,
      );
      setHitStripWidth(resolveTimelineMinimapHitStripWidth(viewportWidth));
      setCanvasHeight(timelineViewportElement.clientHeight);
    };

    const frame = requestAnimationFrame(measure);

    const observer = new ResizeObserver(measure);
    observer.observe(timelineViewportElement);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [timelineViewportElement, rowCount]);
  return { hasPersistentGutter, hitStripWidth, canvasHeight };
}

export type MinimapGutter = ReturnType<typeof useMinimapGutter>;
