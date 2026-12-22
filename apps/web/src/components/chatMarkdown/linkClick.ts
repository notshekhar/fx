import type { MouseEvent as ReactMouseEvent } from "react";

/** A plain left click nobody has handled: anything else keeps the browser's own behaviour. */
export function isPlainClick(event: ReactMouseEvent<HTMLAnchorElement>): boolean {
  return !(
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}
