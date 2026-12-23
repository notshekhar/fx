/**
 * The conversation's live end, Delta's way.
 *
 * Below the last row the list carries blank room about a window tall (the
 * overscroll spacer), so the input — drawn right under the last row — can be
 * scrolled all the way up to the header. Following the stream must not use
 * that room: the live end is where the last row meets the input with the
 * input at the bottom of the window, which is the list's real end minus the
 * spacer.
 */
import type { LegendListRef } from "@legendapp/list/react";

/** Marks the spacer, so the live end can be found from the DOM. */
export const OVERSCROLL_ATTRIBUTE = "data-timeline-overscroll";

/** How close to the live end still counts as being there. */
const AT_END_SLOP = 24;

/** The conversation's scroller, or null before the list has one. */
export function timelineScroller(list: LegendListRef | null | undefined): HTMLElement | null {
  const node = list?.getScrollableNode?.();
  return node instanceof HTMLElement ? node : null;
}

/**
 * ⌘L's lift: how far above its resting place the input is held, in px, kept
 * on the scroller so following, ⌘↓ and the scroll handler all agree on one
 * live end instead of pulling the lifted input back down.
 */
const LIFT_ATTRIBUTE = "data-live-end-lift";

/** Where ⌘L puts the input's top: this far down the canvas — about a fifth of it above the bottom. */
const REPLY_INPUT_TOP = 0.8;

function liftOf(node: HTMLElement): number {
  return Number(node.getAttribute(LIFT_ATTRIBUTE)) || 0;
}

/** The scroll offset of the live end, or null before the list has a scroller. */
export function liveEndOffset(list: LegendListRef | null | undefined): number | null {
  const node = timelineScroller(list);
  if (!node) return null;
  const spacer = node.querySelector<HTMLElement>(`[${OVERSCROLL_ATTRIBUTE}]`);
  const resting = Math.max(0, node.scrollHeight - node.clientHeight - (spacer?.offsetHeight ?? 0));
  return Math.min(resting + liftOf(node), Math.max(0, node.scrollHeight - node.clientHeight));
}

/**
 * ⌘L: brings the input to the live end with its top about a fifth of the
 * canvas above the bottom, and keeps it there while the view follows. A short
 * conversation, whose input already sits higher, is left as it is.
 */
export function liftInputForReply(list: LegendListRef | null | undefined, input: Element | null): void {
  const node = timelineScroller(list);
  if (!node || !input || !node.contains(input)) return;
  node.removeAttribute(LIFT_ATTRIBUTE);
  scrollToLiveEnd(list);
  const frame = node.getBoundingClientRect();
  const lift = Math.round(input.getBoundingClientRect().top - (frame.top + frame.height * REPLY_INPUT_TOP));
  if (lift <= 0) return;
  node.setAttribute(LIFT_ATTRIBUTE, String(lift));
  const end = liveEndOffset(list);
  if (end !== null) node.scrollTo({ top: end, behavior: "smooth" });
}

/** Drops ⌘L's lift: the input rests at the bottom again (a thread switch). */
export function clearInputLift(list: LegendListRef | null | undefined): void {
  timelineScroller(list)?.removeAttribute(LIFT_ATTRIBUTE);
}

/** Whether the view is at the live end — or past it, in the blank room below. */
export function isAtLiveEnd(list: LegendListRef | null | undefined): boolean | undefined {
  const node = timelineScroller(list);
  const end = liveEndOffset(list);
  if (!node || end === null) return undefined;
  return node.scrollTop >= end - AT_END_SLOP;
}

/** Brings the live end into view: the last row just above the input, at the window's bottom. */
export function scrollToLiveEnd(list: LegendListRef | null | undefined, animated = false): void {
  const node = timelineScroller(list);
  const end = liveEndOffset(list);
  if (!node || end === null) {
    void list?.scrollToEnd?.({ animated });
    return;
  }
  if (animated) node.scrollTo({ top: end, behavior: "smooth" });
  else node.scrollTop = end;
}

/**
 * Keeps a following view with the live end in sight.
 *
 * `parked` is whether the reader left the view in the blank room below the
 * live end (the input up the window, Delta-style). Then only an end that has
 * moved below the window is followed: the reply grows down from where the
 * reader put it, and the view moves only once it reaches the bottom. Pulling
 * the view back to the live end instead is what dragged the chat down on
 * every send.
 *
 * Not parked, the view is held exactly at the live end either way it moves —
 * a row leaving (the "Working" row when a turn ends) would otherwise leave
 * the view past the end, and the input would rise by that row's height.
 */
export function followLiveEnd(list: LegendListRef | null | undefined, parked: boolean): void {
  const node = timelineScroller(list);
  const end = liveEndOffset(list);
  if (!node || end === null) return;
  const next = followedScrollTop(node.scrollTop, end, parked);
  if (next !== null) node.scrollTop = next;
}

/** Where `followLiveEnd` moves the view, or null to leave it. Exported for tests. */
export function followedScrollTop(scrollTop: number, end: number, parked: boolean): number | null {
  const behind = scrollTop < end - 0.5;
  const ahead = scrollTop > end + 0.5;
  return behind || (ahead && !parked) ? end : null;
}

/** Whether the view sits in the blank room below the live end, more than `slop` px past it. */
export function isPastLiveEnd(list: LegendListRef | null | undefined, slop = 1): boolean {
  const node = timelineScroller(list);
  const end = liveEndOffset(list);
  return node !== null && end !== null && node.scrollTop > end + slop;
}

/** Past the live end by more than counts as being at it: the reader parked the input up the window. */
export function isParkedPastLiveEnd(list: LegendListRef | null | undefined): boolean {
  return isPastLiveEnd(list, AT_END_SLOP);
}

/** Whether the whole input is inside the window, so sending needs no scroll to show it. */
export function isInputInView(list: LegendListRef | null | undefined): boolean {
  const node = timelineScroller(list);
  const dock = node?.querySelector<HTMLElement>("[data-composer-dock]");
  if (!node || !dock) return false;
  const frame = node.getBoundingClientRect();
  const input = dock.getBoundingClientRect();
  return input.top >= frame.top && input.bottom <= frame.bottom;
}

/**
 * Keeps the line being typed in view: when the caret (or, without one, the
 * input's bottom) has gone below what the footer bar leaves visible, scrolls
 * down just that far. Never scrolls up — the input's top stays where it is.
 */
export function revealCaret(list: LegendListRef | null | undefined, bottomInset: number): void {
  const node = timelineScroller(list);
  if (!node) return;
  const dock = node.querySelector<HTMLElement>("[data-composer-dock]");
  if (!dock) return;
  let bottom = dock.getBoundingClientRect().bottom;
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0 && dock.contains(selection.anchorNode)) {
    const caret = selection.getRangeAt(0).getBoundingClientRect();
    if (caret.height > 0) bottom = caret.bottom + 8;
  }
  const visibleBottom = node.getBoundingClientRect().bottom - bottomInset;
  if (bottom > visibleBottom) node.scrollTop += bottom - visibleBottom;
}
