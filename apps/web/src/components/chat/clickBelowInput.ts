/**
 * The input is the conversation's last row, and below it the canvas is blank
 * room. A click anywhere in that room means "I want to type", the way a click
 * under the last line of an editor puts the caret there — not only a click on
 * the input's own line.
 */

/** Something a click below the input can still land on (the minimap's strip, a popup). */
const INTERACTIVE = "a, button, input, textarea, select, [role], [contenteditable], [tabindex]";

/** Only what the check reads of a DOM node, so tests can pass a fake. */
interface ClickTarget {
  readonly clientWidth?: number;
  closest(selector: string): unknown;
}

interface Dock {
  contains(node: never): boolean;
  getBoundingClientRect(): { readonly bottom: number };
}

interface ClickBelow {
  readonly button: number;
  readonly clientY: number;
  /** From the target's left edge; past its client width is its scrollbar. */
  readonly offsetX: number;
  readonly target: EventTarget | ClickTarget | null;
}

function asClickTarget(target: ClickBelow["target"]): ClickTarget | null {
  const closest = (target as Partial<ClickTarget> | null)?.closest;
  return typeof closest === "function" ? (target as ClickTarget) : null;
}

/** A plain left click on blank canvas below the input. */
export function isClickBelowInput(event: ClickBelow, dock: Dock | null): boolean {
  const target = asClickTarget(event.target);
  if (!dock || !target || event.button !== 0) return false;
  if (dock.contains(target as never) || target.closest(INTERACTIVE)) return false;
  if (event.offsetX > (target.clientWidth ?? Number.POSITIVE_INFINITY)) return false;
  return event.clientY >= dock.getBoundingClientRect().bottom;
}
