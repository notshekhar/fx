import { memo, useMemo, useState, type CSSProperties } from "react";
import { LegendList } from "@legendapp/list/react";
import { TimelineMinimap } from "./TimelineMinimap";
import { cn } from "~/lib/utils";
import {
  EmptyTimeline,
  TIMELINE_DRAW_DISTANCE,
  TIMELINE_LIST_FADE_HEADER,
  TIMELINE_LIST_HEADER,
  getItemType,
  keyExtractor,
  renderTimelineItem,
  timelineListFooter,
} from "./timeline/listParts";
import { TimelineRowActivityCtx, TimelineRowCtx } from "./timeline/rowContext";
import type { MessagesTimelineRow } from "./timeline/rowTypes";
import type { MessagesTimelineProps } from "./timeline/timelineProps";
import { useAnchoredEndSpace } from "./timeline/useAnchoredEndSpace";
import { useFocusInputBelow } from "./timeline/useFocusInputBelow";
import { useFollowLiveEnd, useHeldPosition } from "./timeline/useFollowLiveEnd";
import { useListReveal } from "./timeline/useListReveal";
import { useOverscrollRoom } from "./timeline/useOverscrollRoom";
import { useTimelineExpansion } from "./timeline/useTimelineExpansion";
import { useMinimapGutter, useTimelineMinimapState } from "./timeline/useTimelineMinimap";
import { useTimelineRowState } from "./timeline/useTimelineRowState";
import { useTimelineRows } from "./timeline/useTimelineRows";
import { useTimelineScrollHandler } from "./timeline/useTimelineScrollHandler";

/** The conversation: it wires the hooks and rows in `timeline/` to the list, and holds no logic of its own. */
export const MessagesTimeline = memo(function MessagesTimeline(props: MessagesTimelineProps) {
  const {
    isWorking,
    listRef,
    contentInsetEndAdjustment,
    onManualNavigation,
    composerDock = null,
    emptyThreadStart = null,
    topFadeEnabled = false,
  } = props;
  const expansion = useTimelineExpansion(props);
  const rows = useTimelineRows(props, expansion);
  const anchoredEndSpace = useAnchoredEndSpace(props, rows);
  const { listLoaded, handleListLoad } = useListReveal(listRef);
  const held = useHeldPosition(onManualNavigation);
  const live = useFollowLiveEnd(props, {
    blocked: held.holdingPosition || anchoredEndSpace !== undefined,
    isEmpty: rows.length === 0,
  });
  const [timelineViewportElement, setTimelineViewportElement] = useState<HTMLDivElement | null>(
    null,
  );
  useOverscrollRoom(props, timelineViewportElement, live.follow);
  const listFooter = useMemo(() => timelineListFooter(composerDock), [composerDock]);
  const handleCanvasMouseDown = useFocusInputBelow(props);
  const minimap = useTimelineMinimapState(listRef, rows);
  const handleScroll = useTimelineScrollHandler({ ...props, live, held, minimap, rows });
  const minimapGutter = useMinimapGutter(timelineViewportElement, rows.length);
  const { sharedState, activityState } = useTimelineRowState(props, expansion);

  if (rows.length === 0 && !isWorking) {
    return (
      <EmptyTimeline
        bottomInset={contentInsetEndAdjustment}
        composerDock={composerDock}
        onMouseDown={handleCanvasMouseDown}
      >
        {emptyThreadStart}
      </EmptyTimeline>
    );
  }

  return (
    <TimelineRowCtx value={sharedState}>
      <TimelineRowActivityCtx value={activityState}>
        <div
          ref={setTimelineViewportElement}
          onClickCapture={held.handleDisclosureClickCapture}
          onMouseDown={handleCanvasMouseDown}
          className="relative h-full min-h-0"
          // Until the list sits at its live end nothing of the thread shows —
          // the input included (index.css) — so opening a thread draws once, in place.
          {...(listLoaded ? {} : { "data-timeline-loading": "true" })}
          // Where the composer's box begins, measured from the bottom: the
          // timeline mask ends there, so rows fade out above the input instead
          // of sliding underneath it (see `.chat-timeline-mask`).
          style={{ "--timeline-bottom-inset": `${contentInsetEndAdjustment}px` } as CSSProperties}
        >
          <LegendList<MessagesTimelineRow>
            ref={listRef}
            data={rows}
            keyExtractor={keyExtractor}
            getItemType={getItemType}
            renderItem={renderTimelineItem}
            estimatedItemSize={90}
            drawDistance={TIMELINE_DRAW_DISTANCE}
            initialScrollAtEnd
            onLoad={handleListLoad}
            {...(anchoredEndSpace ? { anchoredEndSpace } : {})}
            contentInsetEndAdjustment={contentInsetEndAdjustment}
            // Following is done here, to the live end (`follow` above):
            // the list's own would follow into the blank room under it.
            maintainScrollAtEnd={false}
            maintainVisibleContentPosition={{
              data: true,
              // Rows measured above the viewport keep what you are reading
              // still (MEASURED: without it, scrolling up a long chat jumped
              // on half the steps). A just-sent message anchored to the top
              // owns the position itself, so then it stays off.
              size: !anchoredEndSpace,
            }}
            onScroll={handleScroll}
            className={cn(
              "h-full min-h-0 overflow-x-hidden overscroll-y-contain [overflow-anchor:none] [scrollbar-gutter:stable]",
              // The caret the browser scrolls to stays above the footer bar.
              "[scroll-padding-bottom:calc(var(--timeline-bottom-inset,0px)+8px)]",
              "chat-timeline-mask",
              topFadeEnabled && "chat-timeline-scroll-fade",
              !listLoaded && "opacity-0",
            )}
            ListHeaderComponent={topFadeEnabled ? TIMELINE_LIST_FADE_HEADER : TIMELINE_LIST_HEADER}
            ListFooterComponent={listFooter}
          />
          <TimelineMinimap
            currentIndex={minimap.currentIndex}
            items={minimap.items}
            scrollNode={minimap.scrollNode}
            bottomInset={contentInsetEndAdjustment}
            hasPersistentGutter={minimapGutter.hasPersistentGutter}
            hitStripWidth={minimapGutter.hitStripWidth}
            stripMap={minimap.stripMap}
            onSelect={(item) => {
              onManualNavigation();
              void listRef.current?.scrollToIndex({
                index: item.rowIndex,
                animated: true,
                viewOffset: 24,
              });
            }}
          />
        </div>
      </TimelineRowActivityCtx>
    </TimelineRowCtx>
  );
});
