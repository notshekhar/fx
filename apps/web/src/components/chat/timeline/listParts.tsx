import type { ReactNode, MouseEvent } from "react";
import { READING_COLUMN } from "../TimelineGutter";
import { cn } from "~/lib/utils";
import { OVERSCROLL_ATTRIBUTE } from "../liveEnd";
import { ComposerDockSlot } from "../ComposerDockSlot";
import { TimelineRowContent } from "./TimelineRowContent";
import type { MessagesTimelineRow } from "./rowTypes";

/**
 * How far past the viewport rows are rendered (and so measured), in px. The
 * default 250 meant a row was first drawn at its estimated size only as it
 * scrolled in, then re-measured on screen — MEASURED: scrolling up a long chat
 * 150px at a time, the content moved 47-125px instead on 16 of 31 steps.
 */
export const TIMELINE_DRAW_DISTANCE = 1200;
export const TIMELINE_LIST_HEADER = <div className="h-3 sm:h-4" />;
export const TIMELINE_LIST_FADE_HEADER = <div className="h-10 sm:h-12" />;
/**
 * After the last row: a little air, the input (the conversation's last row,
 * Delta's way), then blank room so the input can be scrolled up to the
 * header. Following the stream stops above that room (see liveEnd.ts).
 */
export function timelineListFooter(composerDock: HTMLElement | null | undefined) {
  return (
    <div>
      <div className="h-3 sm:h-4" />
      <ComposerDockSlot node={composerDock} />
      <div
        {...{ [OVERSCROLL_ATTRIBUTE]: "true" }}
        aria-hidden
        style={{ height: "max(0px, calc(var(--timeline-overscroll, 0px)))" }}
      />
    </div>
  );
}

/** An empty thread is the input, at the top of the canvas, and what a new one offers under it. */
export function EmptyTimeline({
  bottomInset,
  composerDock,
  onMouseDown,
  children,
}: {
  bottomInset: number;
  composerDock: HTMLElement | null;
  onMouseDown: (event: MouseEvent) => void;
  children: ReactNode;
}) {
  return (
    <div
      className="h-full min-h-0 overflow-y-auto pt-[15px]"
      onMouseDown={onMouseDown}
      // Room for the footer bar, which the browser's own scroll-to-caret
      // must keep the line being typed above.
      style={{ paddingBottom: bottomInset + 15, scrollPaddingBottom: bottomInset + 8 }}
    >
      <ComposerDockSlot node={composerDock} />
      {children}
    </div>
  );
}

export function keyExtractor(item: MessagesTimelineRow) {
  return item.id;
}

export function getItemType(item: MessagesTimelineRow) {
  return item.kind === "message" ? `message:${item.message.role}` : item.kind;
}

// Module-level so its identity never changes. Row components read shared state
// from TimelineRowCtx, which propagates through LegendList's memo.
export function renderTimelineItem({ item }: { item: MessagesTimelineRow }) {
  return (
    <div
      className={cn(READING_COLUMN.className, "canvas-zoom overflow-x-clip")}
      style={READING_COLUMN.style}
      data-timeline-root="true"
    >
      <TimelineRowContent row={item} />
    </div>
  );
}
