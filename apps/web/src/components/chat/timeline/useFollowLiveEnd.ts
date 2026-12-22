import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { followLiveEnd, isParkedPastLiveEnd } from "../liveEnd";
import type { MessagesTimelineProps } from "./timelineProps";

/** How long an expansion takes to measure before "back at the end" means the reader went there. */
const HOLD_SETTLE_MS = 400;

/**
 * Expanding or collapsing something in the timeline (a tool group, a folded
 * turn, a tool's output) is the reader taking the scroll: the click is not a
 * scroll gesture, so without this the follow-the-bottom mode stayed on and
 * the grown row dragged the view to the end of the chat. Caught at the list
 * so every disclosure control is covered, and set in the same render as the
 * expansion so `maintainScrollAtEnd` is already off when the row grows.
 * Released once the reader is back at the end (scrolled there or sent).
 */
export function useHeldPosition(onManualNavigation: () => void) {
  const [holdingPosition, setHoldingPosition] = useState(false);
  const holdStartedAtRef = useRef(0);
  const handleDisclosureClickCapture = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest("[aria-expanded]")) return;
      holdStartedAtRef.current = performance.now();
      setHoldingPosition(true);
      onManualNavigation();
    },
    [onManualNavigation],
  );
  // Back at the end after the expansion has settled: follow again.
  const releaseOnceSettled = useCallback(() => {
    if (performance.now() - holdStartedAtRef.current > HOLD_SETTLE_MS) {
      setHoldingPosition(false);
    }
  }, []);
  return { holdingPosition, handleDisclosureClickCapture, releaseOnceSettled };
}

export type HeldPosition = ReturnType<typeof useHeldPosition>;

/**
 * Following the stream: while the view follows, every change in size —
 * rows growing or leaving, the input resizing, the room below it — puts the
 * view back at the live end. A ResizeObserver runs after layout and before
 * paint, so the correction lands in the same frame as the change; the
 * list's own size notice came a frame late (MEASURED: the input flicked
 * 59px down and back on every send).
 */
export function useFollowLiveEnd(
  { listRef, followsLiveEnd }: Pick<MessagesTimelineProps, "listRef" | "followsLiveEnd">,
  { blocked, isEmpty }: { blocked: boolean; isEmpty: boolean },
) {
  const followBlockedRef = useRef(false);
  // eslint-disable-next-line react-hooks/refs -- a render-time mirror read by the observer
  followBlockedRef.current = blocked;
  const followsLiveEndRef = useRef(followsLiveEnd);
  // eslint-disable-next-line react-hooks/refs -- a render-time mirror read by the observer
  followsLiveEndRef.current = followsLiveEnd;
  // Whether the READER left the view in the blank room below the live end.
  // Only a scroll made outside follow mode sets it (a gesture is the one way
  // out of following), so the list's own scrolls never park the view; it
  // clears once the view is back at the live end.
  const parkedRef = useRef(false);
  const follow = useCallback(() => {
    if (followsLiveEndRef.current() && !followBlockedRef.current) {
      followLiveEnd(listRef.current, parkedRef.current);
    }
  }, [listRef]);
  const noteWhereReaderLeftView = useCallback(() => {
    if (!isParkedPastLiveEnd(listRef.current)) parkedRef.current = false;
    else if (!followsLiveEndRef.current()) parkedRef.current = true;
  }, [listRef]);
  useEffect(() => {
    let frame = 0;
    const resize = new ResizeObserver(follow);
    const attach = (framesLeft: number) => {
      const node = listRef.current?.getScrollableNode?.();
      if (node instanceof HTMLElement && node.firstElementChild) {
        for (const child of node.children) resize.observe(child);
      } else if (framesLeft > 0) frame = requestAnimationFrame(() => attach(framesLeft - 1));
    };
    attach(30);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [listRef, follow, isEmpty]);
  return { follow, noteWhereReaderLeftView };
}

export type FollowLiveEnd = ReturnType<typeof useFollowLiveEnd>;
