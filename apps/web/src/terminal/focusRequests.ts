/**
 * "Put the caret in this terminal", held until the terminal can take it.
 *
 * A terminal opened from a menu or ⌘J mounts and builds its xterm surface
 * asynchronously, so the request outlives the click that made it. It is
 * consumed exactly once: a tab that remounts later (the thread was switched
 * away and back) must not steal focus from the composer.
 */
import { useEffect } from "react";

import type { TerminalSurface } from "./xterm/surface";

const pending = new Set<string>();
const listeners = new Set<(key: string) => void>();

/** Identifies one terminal across threads: `<scoped thread key>:<terminal id>`. */
export function terminalFocusKey(threadKey: string, terminalId: string): string {
  return `${threadKey}:${terminalId}`;
}

export function requestTerminalFocus(key: string): void {
  pending.add(key);
  for (const listener of listeners) listener(key);
}

/** True, once, when focus was requested for `key` and not yet taken. */
export function takeTerminalFocusRequest(key: string): boolean {
  return pending.delete(key);
}

/** Hears requests made while a terminal is already mounted. */
export function onTerminalFocusRequest(listener: (key: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Focuses `surface` for any request aimed at `key`, pending or arriving later. */
export function useTerminalFocusRequests(surface: TerminalSurface | null, key: string): void {
  useEffect(() => {
    if (!surface) return;
    const focus = () => window.requestAnimationFrame(() => surface.focus());
    if (takeTerminalFocusRequest(key)) focus();
    return onTerminalFocusRequest((requested) => {
      if (requested === key && takeTerminalFocusRequest(key)) focus();
    });
  }, [key, surface]);
}
