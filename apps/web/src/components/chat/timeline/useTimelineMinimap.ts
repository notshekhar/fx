import { useCallback, useEffect, useMemo, useState, type RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";
import { deriveTimelineMinimapItems } from "../TimelineMinimap";
import {
  resolveTimelineMinimapHasPersistentGutter,
  resolveTimelineMinimapHitStripWidth,
} from "./minimapGeometry";
import type { MessagesTimelineRow } from "./rowTypes";

/** The minimap's marks, and which one the reader is at. */
export function useTimelineMinimapState(
  listRef: RefObject<LegendListRef | null>,
  rows: MessagesTimelineRow[],
) {
  const [stripMap] = useState(() => new Map<string, HTMLSpanElement>());
  const [currentIndex, setCurrentIndex] = useState<number | null>(null);
  const items = useMemo(() => deriveTimelineMinimapItems(rows), [rows]);
  const scrollNode = useCallback(() => {
    const node = listRef.current?.getScrollableNode?.();
    return node instanceof HTMLElement ? node : null;
  }, [listRef]);
  return { stripMap, currentIndex, setCurrentIndex, items, scrollNode };
}

export type TimelineMinimapState = ReturnType<typeof useTimelineMinimapState>;

/** The room the minimap has beside the reading column, kept up with the viewport's width. */
export function useMinimapGutter(timelineViewportElement: HTMLElement | null, rowCount: number) {
  const [hasPersistentGutter, setHasPersistentGutter] = useState(false);
  const [hitStripWidth, setHitStripWidth] = useState(0);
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
    };

    const frame = requestAnimationFrame(measure);

    const observer = new ResizeObserver(measure);
    observer.observe(timelineViewportElement);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [timelineViewportElement, rowCount]);
  return { hasPersistentGutter, hitStripWidth };
}
