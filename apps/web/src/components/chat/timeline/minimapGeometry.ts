/** Each prompt's tick has a slot this tall, however many there are: ticks never squeeze together. */
export const TIMELINE_MINIMAP_ITEM_SPACING = 8;
export const TIMELINE_MINIMAP_MIN_ITEMS = 2;
export const TIMELINE_MINIMAP_PERSISTENT_GUTTER = 48;
/** The most ticks the rail shows at once; a longer thread's rail scrolls. */
export const TIMELINE_MINIMAP_WINDOW = 100;
/** Left free above and below the rail, so the preview of an end tick stays on the canvas. */
const TIMELINE_MINIMAP_MARGIN = 64;
/** How many ticks stay in sight past the reader's when the rail follows the conversation. */
const TIMELINE_MINIMAP_REVEAL_MARGIN = 3;

/** The prompts on screen, by index; with none on screen, the last one above the view. */
export interface MinimapPlace {
  readonly first: number;
  readonly last: number;
}

/** The rail's height: whole ticks only, as many as there are, fit, and are allowed. */
export function resolveMinimapRailHeight(itemCount: number, canvasHeight: number): number {
  const fitting = Math.floor((canvasHeight - 2 * TIMELINE_MINIMAP_MARGIN) / TIMELINE_MINIMAP_ITEM_SPACING);
  const shown = Math.min(itemCount, TIMELINE_MINIMAP_WINDOW, Math.max(0, fitting));
  return shown * TIMELINE_MINIMAP_ITEM_SPACING;
}

export function resolveMinimapMaxScroll(itemCount: number, railHeight: number): number {
  return Math.max(0, itemCount * TIMELINE_MINIMAP_ITEM_SPACING - railHeight);
}

/** Where a tick's middle is on the rail, from the rail's top. */
export function resolveMinimapTickTop(index: number, scrollTop: number): number {
  return (index + 0.5) * TIMELINE_MINIMAP_ITEM_SPACING - scrollTop;
}

export function resolveMinimapIndexFromPointer(input: {
  readonly itemCount: number;
  readonly railHeight: number;
  readonly scrollTop: number;
  /** On screen, where a zoomed canvas makes the rail another height than its own. */
  readonly rail: { readonly top: number; readonly height: number };
  readonly pointerY: number;
}): number | null {
  if (input.itemCount <= 0 || input.rail.height <= 0) return null;
  const onRail = ((input.pointerY - input.rail.top) / input.rail.height) * input.railHeight;
  const index = Math.floor((onRail + input.scrollTop) / TIMELINE_MINIMAP_ITEM_SPACING);
  return clamp(index, 0, input.itemCount - 1);
}

/** The scroll that brings `place` onto the rail, moving it no further than needed. */
export function revealOnMinimap(
  place: MinimapPlace,
  rail: { readonly itemCount: number; readonly height: number; readonly scrollTop: number },
): number {
  const maxScroll = resolveMinimapMaxScroll(rail.itemCount, rail.height);
  const top = (place.first - TIMELINE_MINIMAP_REVEAL_MARGIN) * TIMELINE_MINIMAP_ITEM_SPACING;
  const bottom = (place.last + 1 + TIMELINE_MINIMAP_REVEAL_MARGIN) * TIMELINE_MINIMAP_ITEM_SPACING;
  // Top last: with more on screen than the rail holds, its first is the one shown.
  return clamp(Math.min(Math.max(rail.scrollTop, bottom - rail.height), top), 0, maxScroll);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * The canvas keeps this much free on its right for the minimap (READING_COLUMN
 * pads its end by it), so the marks never sit over the conversation.
 */
export const TIMELINE_MINIMAP_GUTTER = 64;

function rightGutter(viewportWidth: number): number {
  return Math.min(viewportWidth, TIMELINE_MINIMAP_GUTTER);
}

export function resolveTimelineMinimapHasPersistentGutter(viewportWidth: number): boolean {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return false;
  }

  const sideGutter = rightGutter(viewportWidth);
  return sideGutter >= TIMELINE_MINIMAP_PERSISTENT_GUTTER;
}

export const TIMELINE_MINIMAP_HIT_STRIP_LEFT = 12;
export const TIMELINE_MINIMAP_HIT_STRIP_MAX_WIDTH = 40;
export const TIMELINE_MINIMAP_EXPANDED_HIT_STRIP_WIDTH = "22rem";

/**
 * The minimap overlays the viewport's right edge, beside the left-aligned
 * reading column, so the gutter between them shrinks under browser zoom or a
 * narrow pane. A fixed-width hover strip would then sit on top of the message
 * text and swallow its pointer events. Cap the strip's width so it never
 * extends past the gutter into the content column; 0 disables the strip.
 */
export function resolveTimelineMinimapHitStripWidth(viewportWidth: number): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return 0;
  }

  const sideGutter = rightGutter(viewportWidth);
  return Math.max(
    0,
    Math.min(
      TIMELINE_MINIMAP_HIT_STRIP_MAX_WIDTH,
      Math.floor(sideGutter) - TIMELINE_MINIMAP_HIT_STRIP_LEFT,
    ),
  );
}

/**
 * Once the preview is open, keep the full preview and the space leading to it
 * interactive. The collapsed strip remains gutter-capped so it cannot block
 * selecting message text.
 */
export function resolveTimelineMinimapInteractiveWidth(
  collapsedWidth: number,
  expanded: boolean,
): number | string {
  return expanded ? TIMELINE_MINIMAP_EXPANDED_HIT_STRIP_WIDTH : collapsedWidth;
}
