/**
 * Where the composer's `/`, `@` and stash menus open. Above the input by
 * default, as in a chat at its end; below it when the input sits high in the
 * window (oren's composer follows the conversation, so in a new thread it is at
 * the top) and there isn't room above. The menu then shrinks to the space it
 * has, so it never runs off the window.
 */

/** Gap between the input and the menu. */
const GAP_PX = 8;
/** Kept clear at the window's edge. */
const EDGE_PX = 16;
/** The list's full height (18rem); with this much room above, it opens above. */
export const MENU_FULL_HEIGHT_PX = 288;
/** Never smaller than a few rows. */
const MIN_HEIGHT_PX = 96;

export interface AnchorRect {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly width: number;
}

export type ComposerMenuPlacement =
  | { readonly side: "above"; readonly bottom: number; readonly left: number; readonly width: number; readonly maxHeight: number }
  | { readonly side: "below"; readonly top: number; readonly left: number; readonly width: number; readonly maxHeight: number };

export function composerMenuPlacement(anchor: AnchorRect, viewportHeight: number): ComposerMenuPlacement {
  const above = anchor.top - GAP_PX - EDGE_PX;
  const below = viewportHeight - anchor.bottom - GAP_PX - EDGE_PX;
  const { left, width } = anchor;
  if (above >= MENU_FULL_HEIGHT_PX || above >= below) {
    return { side: "above", bottom: viewportHeight - anchor.top + GAP_PX, left, width, maxHeight: Math.max(MIN_HEIGHT_PX, above) };
  }
  return { side: "below", top: anchor.bottom + GAP_PX, left, width, maxHeight: Math.max(MIN_HEIGHT_PX, below) };
}
