import { useCallback, useEffect } from "react";
import { markMinimapInView } from "../TimelineMinimap";
import { isAtLiveEnd, isPastLiveEnd } from "../liveEnd";
import type { MessagesTimelineRow } from "./rowTypes";
import { resolveTimelineIsAtEnd } from "./timelineLayout";
import type { MessagesTimelineProps } from "./timelineProps";
import type { FollowLiveEnd, HeldPosition } from "./useFollowLiveEnd";
import type { TimelineMinimapState } from "./useTimelineMinimap";

/** What a scroll changes: whether the reader is at the end, and the minimap's place. */
export function useTimelineScrollHandler({
  listRef,
  onIsAtEndChange,
  live: { follow, noteWhereReaderLeftView },
  held: { releaseOnceSettled },
  minimap: { items: minimapItems, stripMap: minimapStripMap, setCurrentIndex },
  rows,
}: Pick<MessagesTimelineProps, "listRef" | "onIsAtEndChange"> & {
  live: FollowLiveEnd;
  held: HeldPosition;
  minimap: TimelineMinimapState;
  rows: MessagesTimelineRow[];
}) {
  const handleScroll = useCallback(() => {
    const state = listRef.current?.getState?.();
    // The live end, not the list's: the blank room below it is not "away".
    const isAtEnd = isAtLiveEnd(listRef.current) ?? resolveTimelineIsAtEnd(state);
    // A scroll the reader did not make (the list re-applying its opening
    // scroll-to-end, which with the room present is the blank room) does not
    // take a following view off the live end.
    if (isPastLiveEnd(listRef.current)) follow();
    noteWhereReaderLeftView();
    if (isAtEnd !== undefined) {
      onIsAtEndChange(isAtEnd);
      if (isAtEnd) releaseOnceSettled();
    }
    if (!state || minimapItems.length === 0) {
      return;
    }

    const current = markMinimapInView(minimapItems, minimapStripMap, state);
    setCurrentIndex((previous) => (previous === current ? previous : current));
  }, [
    listRef,
    minimapItems,
    minimapStripMap,
    setCurrentIndex,
    onIsAtEndChange,
    follow,
    noteWhereReaderLeftView,
    releaseOnceSettled,
  ]);

  useEffect(() => {
    const frame = requestAnimationFrame(handleScroll);
    return () => cancelAnimationFrame(frame);
  }, [handleScroll, rows.length]);
  return handleScroll;
}
