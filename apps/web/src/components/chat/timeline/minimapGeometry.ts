export const TIMELINE_MINIMAP_ITEM_SPACING = 8;
export const TIMELINE_MINIMAP_MIN_ITEMS = 2;
export const TIMELINE_MINIMAP_MAX_HEIGHT_CSS = "calc(100vh - 18rem)";
export const TIMELINE_MINIMAP_PERSISTENT_GUTTER = 48;

export function resolveTimelineMinimapHeightStyle(itemCount: number): string {
  const naturalHeight = Math.max(1, (itemCount - 1) * TIMELINE_MINIMAP_ITEM_SPACING);
  return `min(${naturalHeight}px, ${TIMELINE_MINIMAP_MAX_HEIGHT_CSS})`;
}

export function resolveTimelineMinimapTopPercent(index: number, itemCount: number): number {
  if (itemCount <= 1) {
    return 0;
  }
  return (Math.max(0, Math.min(index, itemCount - 1)) / (itemCount - 1)) * 100;
}

export function resolveTimelineMinimapIndexFromPointer(input: {
  readonly itemCount: number;
  readonly railTop: number;
  readonly railHeight: number;
  readonly pointerY: number;
}): number | null {
  if (input.itemCount <= 0 || input.railHeight <= 0) {
    return null;
  }
  if (input.itemCount === 1) {
    return 0;
  }

  const progress = Math.max(0, Math.min(1, (input.pointerY - input.railTop) / input.railHeight));
  return Math.max(0, Math.min(input.itemCount - 1, Math.round(progress * (input.itemCount - 1))));
}

/** The room right of the reading column, which keeps to the left (Delta's layout). */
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

/**
 * The message the reader is at, for the minimap's previous/next buttons: the
 * first one on screen, else the last one above the view.
 */
export function resolveTimelineMinimapCurrentIndex(input: {
  readonly scrollTop: number;
  readonly scrollBottom: number;
  readonly itemBounds: ReadonlyArray<{ readonly top: number | null; readonly height: number | null }>;
}): number | null {
  let precedingIndex: number | null = null;
  for (const [index, item] of input.itemBounds.entries()) {
    if (item.top === null) continue;
    const inView = item.top < input.scrollBottom && item.top + Math.max(1, item.height ?? 1) > input.scrollTop;
    if (inView) return index;
    if (item.top <= input.scrollTop) precedingIndex = index;
  }
  return precedingIndex;
}

/**
 * The previous/next buttons are 20px wide and centred on the rail line, the
 * strip's right edge, so they reach 10px into the strip.
 */
const TIMELINE_MINIMAP_NAVIGATION_REACH = 10;

/**
 * The buttons hang above and below the strip, outside its height, so the
 * strip's gutter cap doesn't cover them: they take the pointer only when the
 * gutter can hold them (keyboard focus reaches them either way).
 */
export function resolveTimelineMinimapNavigationInteractive(hitStripWidth: number): boolean {
  return hitStripWidth >= TIMELINE_MINIMAP_NAVIGATION_REACH;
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
