import { useEffect, useEffectEvent, useRef, useState } from "react";
import { forwardWheelToTimeline, wheelPixels } from "../timelineMinimapWheel";
import {
  clamp,
  type MinimapPlace,
  resolveMinimapMaxScroll,
  revealOnMinimap,
  TIMELINE_MINIMAP_ITEM_SPACING,
} from "./minimapGeometry";

/** With no wheel for this long the next one starts from where the reader is by then. */
const WHEEL_IDLE_MS = 250;

interface MinimapRailInput {
  readonly itemCount: number;
  readonly railHeight: number;
  readonly place: MinimapPlace | null;
  /** The conversation's scroller. */
  readonly scrollNode: () => HTMLElement | null;
  /** Brings a prompt to the top of the conversation, at once. */
  readonly onStepTo: (index: number) => void;
}

/**
 * The rail's own scroll, for a thread with more prompts than it shows. It and
 * the conversation move each other: a wheel over the rail takes the reader
 * along, one prompt per tick, and reading on scrolls the rail only when the
 * prompts on screen would leave it.
 */
export function useMinimapRail({ itemCount, railHeight, place, scrollNode, onStepTo }: MinimapRailInput) {
  const maxScroll = resolveMinimapMaxScroll(itemCount, railHeight);
  // Null until the reader's place is known: a thread opens at its end.
  const [scroll, setScroll] = useState<number | null>(null);
  const scrollTop = clamp(scroll ?? maxScroll, 0, maxScroll);

  const reveal = (target: MinimapPlace, from = scrollTop) =>
    setScroll(revealOnMinimap(target, { itemCount, height: railHeight, scrollTop: from }));
  const followReader = useEffectEvent(() => {
    if (place) reveal(place);
  });
  useEffect(() => followReader(), [place, itemCount, railHeight]);

  const stepTo = useNextFrameStep(onStepTo);
  /** Where the wheel has taken the reader, in ticks; the list reports its place a frame later. */
  const wheeledRef = useRef<{ position: number; at: number } | null>(null);
  const onWheel = useEffectEvent((event: WheelEvent) => {
    const timeline = scrollNode();
    if (!timeline) return;
    if (maxScroll === 0) {
      forwardWheelToTimeline(event, timeline);
      return;
    }
    if (event.defaultPrevented || event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    const delta = wheelPixels(event, railHeight);
    const wheeled = wheeledRef.current;
    const from = wheeled && event.timeStamp - wheeled.at < WHEEL_IDLE_MS ? wheeled.position : (place?.first ?? itemCount - 1);
    const position = clamp(from + delta / TIMELINE_MINIMAP_ITEM_SPACING, 0, itemCount - 1);
    wheeledRef.current = { position, at: event.timeStamp };
    const index = Math.round(position);
    reveal({ first: index, last: index }, clamp(scrollTop + delta, 0, maxScroll));
    stepTo(index);
  });
  const [wheelTarget, setWheelTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!wheelTarget) return;
    // Not React's onWheel: that one is passive, and could not stop the scroll.
    const listener = (event: WheelEvent) => onWheel(event);
    wheelTarget.addEventListener("wheel", listener, { passive: false });
    return () => wheelTarget.removeEventListener("wheel", listener);
  }, [wheelTarget]);

  return { scrollTop, maxScroll, reveal, wheelTargetRef: setWheelTarget };
}

/** Wheels come faster than frames: the conversation moves once a frame, to the last prompt asked for. */
function useNextFrameStep(onStepTo: (index: number) => void): (index: number) => void {
  const pendingRef = useRef<{ index: number; frame: number } | null>(null);
  useEffect(
    () => () => {
      if (pendingRef.current) cancelAnimationFrame(pendingRef.current.frame);
    },
    [],
  );
  return (index) => {
    if (pendingRef.current) cancelAnimationFrame(pendingRef.current.frame);
    const frame = requestAnimationFrame(() => {
      pendingRef.current = null;
      onStepTo(index);
    });
    pendingRef.current = { index, frame };
  };
}
