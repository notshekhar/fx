import {
  useState,
  useRef,
  useCallback,
  useEffect,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { LegendListRef } from "@legendapp/list/react";
import type { MessageId } from "@loop/contracts";
import { Debouncer } from "@tanstack/react-pacer";
import { CHAT_LIST_ANCHOR_OFFSET } from "@loop/shared/chatList";
import {
  type TimelineScrollMode,
  getAnchoredTurnMetrics,
  pointerIsOnVerticalScrollbar,
  timelineEndLossIsUserDriven,
} from "../chat/timelineScrollAnchoring";
import { isInputInView, scrollToLiveEnd, timelineScroller } from "../chat/liveEnd";
import { listenForScrollGestures, scrollTimelineFrom } from "./timelineGestures";
import type { ComposerOverlayState } from "./useComposerOverlay";
import type { ActiveThreadState } from "./useActiveThread";
import type { TimelineEntries } from "./useTimelineEntries";

/** Following the live end of the transcript, and the gestures that stop it. */
export function useTimelineScroll({
  overlay,
  thread,
  timeline,
}: {
  overlay: ComposerOverlayState;
  thread: ActiveThreadState;
  timeline: TimelineEntries;
}) {
  const { composerOverlayElement, composerOverlayHeight } = overlay;
  const { activeThreadKey, activeThread } = thread;
  const { timelineEntries } = timeline;
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const legendListRef = useRef<LegendListRef | null>(null);
  const [timelinePanel, setTimelinePanel] = useState<HTMLDivElement | null>(null);
  const isAtEndRef = useRef(true);
  const [timelineAnchor, setTimelineAnchor] = useState<{
    readonly threadKey: string | null;
    readonly messageId: MessageId | null;
  }>({ threadKey: activeThreadKey, messageId: null });
  if (timelineAnchor.threadKey !== activeThreadKey) {
    setTimelineAnchor({ threadKey: activeThreadKey, messageId: null });
  }
  const timelineAnchorMessageId = timelineAnchor.messageId;

  // Debounce *showing* the scroll-to-bottom pill so it doesn't flash during
  // thread switches. LegendList fires scroll events with isAtEnd=false while
  // initialScrollAtEnd is settling; hiding is always immediate.
  const showScrollDebouncer = useRef(
    new Debouncer(() => setShowScrollToBottom(true), { wait: 150 }),
  );
  const timelineScrollModeRef = useRef<TimelineScrollMode>("following-end");
  const pendingTimelineAnchorRef = useRef<MessageId | null>(null);
  const positionedTimelineAnchorRef = useRef<MessageId | null>(null);
  const settledTimelineAnchorRef = useRef<MessageId | null>(null);
  const activeTimelineAnchorIndexRef = useRef<number | null>(null);
  const anchorUserScrollGenerationRef = useRef(0);
  const liveFollowUserScrollGenerationRef = useRef<number | null>(0);
  const pendingAnchorScrollRestoreRef = useRef<{
    readonly messageId: MessageId;
    readonly offset: number;
    readonly userScrollGeneration: number;
  } | null>(null);
  const anchorScrollRestoreFrameRef = useRef<number | null>(null);
  const cancelTimelineLiveFollowForUserNavigation = useCallback(() => {
    anchorUserScrollGenerationRef.current += 1;
    timelineScrollModeRef.current = "free-scrolling";
    liveFollowUserScrollGenerationRef.current = null;
    pendingTimelineAnchorRef.current = null;
    positionedTimelineAnchorRef.current = null;
    settledTimelineAnchorRef.current = null;
    activeTimelineAnchorIndexRef.current = null;
    pendingAnchorScrollRestoreRef.current = null;
    if (anchorScrollRestoreFrameRef.current !== null) {
      cancelAnimationFrame(anchorScrollRestoreFrameRef.current);
      anchorScrollRestoreFrameRef.current = null;
    }
  }, []);
  const cancelTimelineLiveFollowForUserNavigationRef = useRef(
    cancelTimelineLiveFollowForUserNavigation,
  );
  useEffect(() => {
    cancelTimelineLiveFollowForUserNavigationRef.current =
      cancelTimelineLiveFollowForUserNavigation;
  }, [cancelTimelineLiveFollowForUserNavigation]);
  const getActiveTimelineTurnMetrics = useCallback(
    (list?: LegendListRef | null) => {
      const resolvedList = list ?? legendListRef.current;
      const anchorIndex = activeTimelineAnchorIndexRef.current;
      const state = resolvedList?.getState();
      if (!resolvedList || !state || anchorIndex === null) {
        return null;
      }

      return getAnchoredTurnMetrics({
        state,
        anchorIndex,
        composerOverlayHeight,
        anchorOffset: CHAT_LIST_ANCHOR_OFFSET,
      });
    },
    [composerOverlayHeight],
  );

  // Live-follow stays active after send/thread-open until an actual list scroll
  // gesture opts out.
  const startFollowing = useCallback(() => {
    isAtEndRef.current = true;
    timelineScrollModeRef.current = "following-end";
    liveFollowUserScrollGenerationRef.current = anchorUserScrollGenerationRef.current;
    pendingTimelineAnchorRef.current = null;
    activeTimelineAnchorIndexRef.current = null;
    showScrollDebouncer.current.cancel();
    setShowScrollToBottom(false);
  }, []);
  const scrollToEnd = useCallback(
    (animated = false) => {
      startFollowing();
      scrollToLiveEnd(legendListRef.current, animated);
    },
    [startFollowing],
  );
  // Sending never moves an input that is on screen: the message lands where
  // the input was and the reply grows down from there, followed once it
  // reaches the window's bottom. Only an input scrolled out of sight is
  // brought back, so the reply is not streaming somewhere the person can't see.
  const followSentMessage = useCallback(() => {
    if (isInputInView(legendListRef.current)) startFollowing();
    else scrollToEnd();
  }, [scrollToEnd, startFollowing]);
  // Gestures are the ONLY way out of follow mode, so every way a person can
  // scroll this list has to be represented here. A bare `pointerdown` used to
  // be, and it meant clicking a tool row or selecting text in a reply silently
  // stopped the transcript following the stream — hence the hit test, which
  // counts only the scrollbar gutter and leaves the transcript clickable.
  //
  // These listen on the always-mounted conversation panel, not on the list's
  // scroll node once per thread. The list mounts only after a thread's messages
  // load, so a one-shot lookup on thread open usually found no node, attached
  // nothing, and left the view "following" a reader who had scrolled away — so
  // the next composer resize (Shift+Enter) re-pinned them to the bottom.
  useEffect(() => {
    if (!timelinePanel) return;
    return listenForScrollGestures(timelinePanel, {
      timeline: () => timelineScroller(legendListRef.current),
      onScrollGesture: () => cancelTimelineLiveFollowForUserNavigationRef.current(),
    });
  }, [timelinePanel]);
  /** Put on what floats over the conversation: a wheel over it scrolls the conversation. */
  const floatingRef = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    return scrollTimelineFrom(element, () => timelineScroller(legendListRef.current));
  }, []);
  useEffect(() => floatingRef(composerOverlayElement), [composerOverlayElement, floatingRef]);
  const onTimelinePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const scrollNode = legendListRef.current?.getScrollableNode();
    if (!scrollNode || !(event.target instanceof Node) || !scrollNode.contains(event.target)) {
      return;
    }
    const rect = scrollNode.getBoundingClientRect();
    if (
      pointerIsOnVerticalScrollbar({
        clientX: event.clientX,
        right: rect.right,
        width: rect.width,
        clientWidth: scrollNode.clientWidth,
      })
    ) {
      cancelTimelineLiveFollowForUserNavigationRef.current();
    }
  }, []);

  const onTimelineAnchorReady = useCallback((messageId: MessageId, anchorIndex: number) => {
    if (pendingTimelineAnchorRef.current === messageId) {
      pendingTimelineAnchorRef.current = null;
    }
    activeTimelineAnchorIndexRef.current = anchorIndex;
    if (positionedTimelineAnchorRef.current === messageId) {
      return;
    }
    positionedTimelineAnchorRef.current = messageId;
    settledTimelineAnchorRef.current = null;
    const positionAnchor = (remainingAttempts: number) => {
      requestAnimationFrame(() => {
        if (positionedTimelineAnchorRef.current !== messageId) {
          return;
        }
        const list = legendListRef.current;
        if (!list) {
          if (remainingAttempts > 0) {
            positionAnchor(remainingAttempts - 1);
          }
          return;
        }
        const scrollNode = list.getScrollableNode();
        let finished = false;
        const finishAnimatedPositioning = () => {
          if (finished) {
            return;
          }
          finished = true;
          window.clearTimeout(fallbackTimer);
          scrollNode.removeEventListener("scrollend", finishAnimatedPositioning);
          if (positionedTimelineAnchorRef.current !== messageId) {
            return;
          }
          const scrollOffset = list.getState().scroll;
          void list.scrollToOffset({ offset: scrollOffset, animated: false });
          settledTimelineAnchorRef.current = messageId;
        };
        const fallbackTimer = window.setTimeout(finishAnimatedPositioning, 750);
        scrollNode.addEventListener("scrollend", finishAnimatedPositioning, { once: true });
        void list.scrollToIndex({
          index: anchorIndex,
          animated: true,
          viewPosition: 0,
          viewOffset: CHAT_LIST_ANCHOR_OFFSET,
        });
      });
    };
    requestAnimationFrame(() => positionAnchor(12));
  }, []);
  const onTimelineAnchorSizeChanged = useCallback((messageId: MessageId) => {
    if (settledTimelineAnchorRef.current !== messageId) {
      return;
    }
    if (liveFollowUserScrollGenerationRef.current === anchorUserScrollGenerationRef.current) {
      return;
    }
    const scrollOffset = legendListRef.current?.getState().scroll;
    if (scrollOffset === undefined) {
      return;
    }
    if (pendingAnchorScrollRestoreRef.current === null) {
      pendingAnchorScrollRestoreRef.current = {
        messageId,
        offset: scrollOffset,
        userScrollGeneration: anchorUserScrollGenerationRef.current,
      };
    }
    if (anchorScrollRestoreFrameRef.current !== null) {
      return;
    }
    anchorScrollRestoreFrameRef.current = requestAnimationFrame(() => {
      anchorScrollRestoreFrameRef.current = null;
      const pending = pendingAnchorScrollRestoreRef.current;
      pendingAnchorScrollRestoreRef.current = null;
      if (
        pending &&
        settledTimelineAnchorRef.current === pending.messageId &&
        pending.userScrollGeneration === anchorUserScrollGenerationRef.current
      ) {
        const list = legendListRef.current;
        const currentScrollOffset = list?.getState().scroll;
        if (
          typeof currentScrollOffset === "number" &&
          Math.abs(currentScrollOffset - pending.offset) <= 2
        ) {
          void list?.scrollToOffset({ offset: pending.offset, animated: false });
        }
      }
    });
  }, []);

  // Position opts IN to following the stream; only a gesture opts out.
  //
  // Reaching the live edge by any means — scrolling down, the minimap, the
  // button — starts following again, so the list's own near-end test stays the
  // way back in. Losing it is the asymmetric half: `isNearEnd` goes false both
  // when the user scrolls up and when the content simply grew past the
  // viewport, and only the first of those is a request. Sending a message
  // triggers the second three times over (the optimistic row lands, the reply
  // streams, the composer collapses back to one line as its draft clears), and
  // when that tore follow mode down the re-pin effect one frame later read the
  // teardown and refused to move — the transcript sat wherever the send left
  // it. That is both halves of the reported flakiness: sent from halfway up it
  // never came down, and sent from the bottom the composer's own collapse
  // walked it up by the height the composer lost.
  const followsLiveEnd = useCallback(() => timelineScrollModeRef.current === "following-end", []);
  const onIsAtEndChange = useCallback((isAtEnd: boolean) => {
    if (isAtEndRef.current === isAtEnd) return;
    isAtEndRef.current = isAtEnd;
    if (isAtEnd) {
      timelineScrollModeRef.current = "following-end";
      liveFollowUserScrollGenerationRef.current = anchorUserScrollGenerationRef.current;
      showScrollDebouncer.current.cancel();
      setShowScrollToBottom(false);
      return;
    }
    if (
      !timelineEndLossIsUserDriven({
        liveFollowUserScrollGeneration: liveFollowUserScrollGenerationRef.current,
        userScrollGeneration: anchorUserScrollGenerationRef.current,
      })
    ) {
      // Content moved, not the reader. Stay armed and let the re-pin effect
      // below close the gap; showing "jump to bottom" here would flash the
      // button on every send.
      return;
    }
    timelineScrollModeRef.current = "free-scrolling";
    liveFollowUserScrollGenerationRef.current = null;
    showScrollDebouncer.current.maybeExecute();
  }, []);

  // Reveals the end of an anchored new turn as it grows. Following the live
  // end is not done here: MessagesTimeline pins it on every size change, in
  // the same frame — re-pinning two frames later from here as well made the
  // input jump and settle.
  useEffect(() => {
    if (!activeThread?.id) {
      return;
    }
    if (timelineScrollModeRef.current === "free-scrolling") {
      return;
    }

    let secondFrame: number | null = null;
    const frame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (timelineScrollModeRef.current === "free-scrolling") {
          return;
        }
        if (pendingTimelineAnchorRef.current !== null) {
          return;
        }
        if (
          positionedTimelineAnchorRef.current !== null &&
          settledTimelineAnchorRef.current !== positionedTimelineAnchorRef.current
        ) {
          return;
        }
        const list = legendListRef.current;
        if (!list) {
          return;
        }

        if (timelineScrollModeRef.current === "anchoring-new-turn") {
          const metrics = getActiveTimelineTurnMetrics(list);
          if (!metrics) {
            return;
          }
          if (metrics.scrollDeltaToRevealEnd <= 1) {
            return;
          }

          const nextOffset = list.getState().scroll + metrics.scrollDeltaToRevealEnd;
          void list.scrollToOffset({ offset: nextOffset, animated: false });
        }
      });
    });

    return () => {
      cancelAnimationFrame(frame);
      if (secondFrame !== null) {
        cancelAnimationFrame(secondFrame);
      }
    };
  }, [activeThread?.id, timelineEntries, getActiveTimelineTurnMetrics]);

  useEffect(() => {
    isAtEndRef.current = true;
    timelineScrollModeRef.current = "following-end";
    liveFollowUserScrollGenerationRef.current = anchorUserScrollGenerationRef.current;
    pendingTimelineAnchorRef.current = null;
    positionedTimelineAnchorRef.current = null;
    settledTimelineAnchorRef.current = null;
    activeTimelineAnchorIndexRef.current = null;
    showScrollDebouncer.current.cancel();
    setShowScrollToBottom(false);
  }, [activeThread?.id]);

  return {
    showScrollToBottom,
    legendListRef,
    setTimelinePanel,
    floatingRef,
    setTimelineAnchor,
    timelineAnchorMessageId,
    cancelTimelineLiveFollowForUserNavigation,
    scrollToEnd,
    followSentMessage,
    onTimelinePointerDown,
    onTimelineAnchorReady,
    onTimelineAnchorSizeChanged,
    followsLiveEnd,
    onIsAtEndChange,
  };
}

export type TimelineScroll = ReturnType<typeof useTimelineScroll>;
