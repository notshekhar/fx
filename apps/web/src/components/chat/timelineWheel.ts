/** Wheels and the conversation: which ones scroll it, and passing on those made beside it. */

/** Pixels per wheel unit in line mode — about one line of text. */
const LINE_HEIGHT_PX = 16;

/**
 * Scrolls the conversation for a wheel over something beside it (the prompt
 * rail, the footer bar), t3code's way: the event is replayed on the timeline
 * first, so its own listeners (leaving follow mode on a scroll gesture) see
 * it, and the timeline scrolls only if none cancels.
 */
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

/** Whether a box between the pointer and `outer` (a long draft, a code block, the queue) scrolls for this wheel itself. */
export function innerBoxScrolls(event: Pick<WheelEvent, "target" | "deltaY">, outer: Element | null): boolean {
  let box = event.target as Element | null;
  while (box && box !== outer) {
    if (hasRoomToScroll(box, event.deltaY) && /auto|scroll/.test(getComputedStyle(box).overflowY)) return true;
    box = box.parentElement;
  }
  return false;
}

function hasRoomToScroll(box: Element, deltaY: number): boolean {
  if (deltaY < 0) return box.scrollTop > 0;
  // A fraction of a pixel is left at the bottom of a zoomed box.
  return box.scrollHeight - box.clientHeight - box.scrollTop > 1;
}
