/**
 * A wheel over a minimap that shows every prompt scrolls the conversation, t3code's way: the event
 * is replayed on the timeline first, so its own listeners (leaving follow mode
 * on a scroll gesture) see it, and the timeline scrolls only if none cancels.
 */

/** Pixels per wheel unit in line mode — about one line of text. */
const LINE_HEIGHT_PX = 16;

export function forwardWheelToTimeline(event: WheelEvent, timeline: HTMLElement): void {
  if (event.defaultPrevented || event.ctrlKey || event.deltaY === 0) return;
  event.preventDefault();
  const forwarded = new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    deltaX: event.deltaX,
    deltaY: event.deltaY,
    deltaZ: event.deltaZ,
    deltaMode: event.deltaMode,
    clientX: event.clientX,
    clientY: event.clientY,
    screenX: event.screenX,
    screenY: event.screenY,
    altKey: event.altKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
  });
  if (!timeline.dispatchEvent(forwarded)) return;
  timeline.scrollBy({ top: wheelPixels(event, timeline.clientHeight) });
}

/** How far a wheel scrolls, in pixels, whichever unit it came in. */
export function wheelPixels(event: Pick<WheelEvent, "deltaY" | "deltaMode">, pageHeight: number): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * LINE_HEIGHT_PX;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * pageHeight;
  return event.deltaY;
}
