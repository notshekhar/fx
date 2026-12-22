import { useEffect, useLayoutEffect, useState } from "react";
import { revealCaret } from "../liveEnd";
import { useCanvasZoom } from "~/lib/zoom";
import type { MessagesTimelineProps } from "./timelineProps";

/** How long an opened list is left to settle before the room below the input is added. */
const OVERSCROLL_SETTLE_MS = 1500;

// The blank room under the input: enough for the input to reach the top
// of the canvas (its 15px inset), less the air already below the last row.
// Laid out with the inset it offsets, in the same commit: the two always sum
// to one viewport, so the scroll height never moves while the input resizes.
//
// The input grows down as it is typed into; its top holds still. Should the
// line being typed go below the window, the page scrolls just enough to keep
// it in view — the input is never capped, never lifted, never pinned.
export function useOverscrollRoom(
  {
    listRef,
    contentInsetEndAdjustment,
    composerDock = null,
  }: Pick<MessagesTimelineProps, "listRef" | "contentInsetEndAdjustment" | "composerDock">,
  timelineViewportElement: HTMLElement | null,
  follow: () => void,
) {
  const overscrollReady = useOverscrollReady(timelineViewportElement);
  const canvasZoom = useCanvasZoom();
  useLayoutEffect(() => {
    const element = timelineViewportElement;
    if (!element) return;
    // On-screen height: the dock is inside the zoomed canvas, the spacer isn't.
    const dockHeightNow = () => composerDock?.getBoundingClientRect().height ?? 0;
    let dockHeight = dockHeightNow();
    const apply = () => {
      const room = overscrollReady
        ? Math.max(0, element.clientHeight - contentInsetEndAdjustment - 15 - dockHeight)
        : 0;
      element.style.setProperty("--timeline-overscroll", `${room}px`);
    };
    const onDockResize = () => {
      const next = dockHeightNow();
      const grew = next > dockHeight;
      dockHeight = next;
      apply();
      follow();
      if (grew) revealCaret(listRef.current, contentInsetEndAdjustment);
    };
    const onViewportResize = () => {
      apply();
      follow();
    };
    apply();
    const resize = new ResizeObserver(onViewportResize);
    resize.observe(element);
    const dockResize = new ResizeObserver(onDockResize);
    if (composerDock) dockResize.observe(composerDock);
    return () => {
      resize.disconnect();
      dockResize.disconnect();
    };
  }, [
    timelineViewportElement,
    contentInsetEndAdjustment,
    composerDock,
    listRef,
    overscrollReady,
    canvasZoom,
    follow,
  ]);
}

// Not there while the list opens: LegendList's initial scroll-to-end keeps
// re-applying for a few frames, and with the room present its "end" is the
// blank room (MEASURED: the input jumped to the top ~100ms after opening).
// Without it the list's end is the live end; the room comes in once the
// reader scrolls, or after the opening has settled — adding room below
// never moves what is on screen.
function useOverscrollReady(timelineViewportElement: HTMLElement | null): boolean {
  const [overscrollReady, setOverscrollReady] = useState(false);
  useEffect(() => {
    if (overscrollReady || !timelineViewportElement) return;
    const ready = () => setOverscrollReady(true);
    const timer = window.setTimeout(ready, OVERSCROLL_SETTLE_MS);
    const options = { capture: true, passive: true, once: true } as const;
    timelineViewportElement.addEventListener("wheel", ready, options);
    timelineViewportElement.addEventListener("touchmove", ready, options);
    return () => {
      window.clearTimeout(timer);
      timelineViewportElement.removeEventListener("wheel", ready, { capture: true });
      timelineViewportElement.removeEventListener("touchmove", ready, { capture: true });
    };
  }, [overscrollReady, timelineViewportElement]);
  return overscrollReady;
}
