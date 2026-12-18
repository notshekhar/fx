/**
 * How far the input row rises to sit under the last message, Delta's way.
 *
 * In Delta the input is the conversation's last row: an empty thread has it
 * at the top of the canvas, a short thread right under the last message with
 * empty canvas below, and once the thread outgrows the window it pins above
 * the footer. fx draws the input over the list's bottom (so the virtualised
 * list keeps scrolling on its own) and lifts everything above the footer by
 * the empty room between the last drawn row and the overlay's top.
 *
 * Measured on screen, not from the list's layout numbers: those leave out the
 * list's header spacer and offsets, and the lift came out 35px too high.
 */
import type { LegendListRef } from "@legendapp/list/react";
import { useEffect, useState, type RefObject } from "react";

/** The transform that applies the lift ChatView sets as `--composer-lift`. */
export const LIFTED = "translateY(calc(-1 * var(--composer-lift, 0px)))";

/** The canvas inset above the first row (Delta's, measured: 15px). */
const BODY_INSET_TOP = 15;
/** Frames to wait for a freshly mounted list to report its state. */
const ATTACH_FRAMES = 10;

/** The empty room between the last row and the overlay, or 0 once rows reach it. */
export function composerLift({
  overlayTop,
  contentBottom,
}: {
  overlayTop: number;
  contentBottom: number;
}): number {
  return Math.max(0, Math.round(overlayTop - contentBottom));
}

/** The bottom of the lowest row drawn in the container, or null when none is. */
function lastRowBottom(container: HTMLElement): number | null {
  let bottom: number | null = null;
  for (const row of container.querySelectorAll("[data-timeline-row-id]")) {
    const rect = row.getBoundingClientRect();
    if (rect.height > 0) bottom = Math.max(bottom ?? rect.bottom, rect.bottom);
  }
  return bottom;
}

function measure(container: HTMLElement | null, overlay: HTMLElement | null): number {
  if (!container || !overlay) return 0;
  // No rows yet: the input is the canvas's first row.
  const contentBottom =
    lastRowBottom(container) ?? container.getBoundingClientRect().top + BODY_INSET_TOP;
  return composerLift({ overlayTop: overlay.getBoundingClientRect().top, contentBottom });
}

export interface ComposerLiftOptions {
  readonly listRef: RefObject<LegendListRef | null>;
  /** The element the list fills. */
  readonly containerRef: RefObject<HTMLElement | null>;
  /** The input row and footer drawn over the list's bottom; its own top is never lifted. */
  readonly overlay: HTMLElement | null;
  /** Changes when rows come or go, so the list is re-attached once it mounts. */
  readonly rowCount: number;
}

/** Re-measured when the list's content moves, it scrolls, or anything resizes. */
export function useComposerLift({
  listRef,
  containerRef,
  overlay,
  rowCount,
}: ComposerLiftOptions): number {
  const [lift, setLift] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    const stops: Array<() => void> = [];
    let frame = 0;
    const update = () => setLift(measure(container, overlay));
    const attach = (framesLeft: number) => {
      const state = listRef.current?.getState();
      if (state) {
        stops.push(state.listen("totalSize", update), state.listen("lastPositionUpdate", update));
      } else if (rowCount > 0 && framesLeft > 0) {
        frame = requestAnimationFrame(() => attach(framesLeft - 1));
      }
      update();
    };
    attach(ATTACH_FRAMES);
    const resize = new ResizeObserver(update);
    if (container) resize.observe(container);
    if (overlay) resize.observe(overlay);
    // Rows move on scroll; the list's scroller is inside the container.
    container?.addEventListener("scroll", update, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      container?.removeEventListener("scroll", update, { capture: true });
      for (const stop of stops) stop();
    };
  }, [listRef, containerRef, overlay, rowCount]);

  return lift;
}
