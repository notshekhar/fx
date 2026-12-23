import { forwardWheelToTimeline, innerBoxScrolls } from "../chat/timelineWheel";

export interface TimelineGestures {
  /** The conversation's scroller; null until the list mounts. */
  readonly timeline: () => HTMLElement | null;
  /** The reader scrolled the conversation. */
  readonly onScrollGesture: () => void;
}

/**
 * Hears the reader scroll anywhere in the conversation's panel, the input
 * included. DOM listeners, not React's `onWheel`: the input sits in the
 * conversation but is rendered by the footer through a portal, and React sends
 * its events there. So a wheel over the input never stopped the follow mode,
 * which then pulled every small step back to the live end.
 */
export function listenForScrollGestures(panel: HTMLElement, { timeline, onScrollGesture }: TimelineGestures): () => void {
  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.deltaY === 0 || innerBoxScrolls(event, timeline())) return;
    onScrollGesture();
  };
  panel.addEventListener("wheel", onWheel, { passive: true });
  panel.addEventListener("touchmove", onScrollGesture, { passive: true });
  return () => {
    panel.removeEventListener("wheel", onWheel);
    panel.removeEventListener("touchmove", onScrollGesture);
  };
}

/**
 * What floats over the conversation (the footer bar, the "Scroll to end" pill)
 * scrolls it under a wheel. Without this, scrolling up from the input stopped
 * dead once the input had moved on and the pointer was over one of them.
 */
export function scrollTimelineFrom(floating: HTMLElement, timeline: TimelineGestures["timeline"]): () => void {
  const onWheel = (event: WheelEvent) => {
    const scroller = timeline();
    if (scroller && !innerBoxScrolls(event, floating)) forwardWheelToTimeline(event, scroller);
  };
  // Not passive: forwarding takes the event over.
  floating.addEventListener("wheel", onWheel, { passive: false });
  return () => floating.removeEventListener("wheel", onWheel);
}
