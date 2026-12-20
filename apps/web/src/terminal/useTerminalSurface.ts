import { type RefObject, useEffect, useEffectEvent, useState } from "react";

import { terminalThemeFromApp } from "./theme";
import { TerminalSurface } from "./xterm/surface";

/** What the surface reports back; read fresh on every call, so props may change freely. */
export interface TerminalSurfaceHandlers {
  readonly onData: (data: string) => void;
  readonly onResize: (cols: number, rows: number) => void;
  readonly onCopy: (text: string) => void;
  /** Return false to keep the key from the shell (the app handled it). */
  readonly beforeKey: (event: KeyboardEvent) => boolean;
  readonly onLinkActivate: (text: string, event: MouseEvent) => void;
  readonly onSelectionChange: (hasSelection: boolean) => void;
}

/** Long enough for the panel's first layout pass to settle before measuring the grid. */
const INITIAL_FIT_DELAY_MS = 30;

/** Re-reads the theme whenever the app flips light/dark or switches palette. */
function followAppTheme(surface: TerminalSurface, mount: HTMLElement): () => void {
  const observer = new MutationObserver(() => surface.setTheme(terminalThemeFromApp(mount)));
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style"],
  });
  return () => observer.disconnect();
}

/** One deferred fit once the panel has its real size, keeping the view pinned to the bottom. */
function settleInitialFit(surface: TerminalSurface): () => void {
  const timer = window.setTimeout(() => {
    const wasAtBottom = surface.isAtBottom();
    surface.fit();
    if (wasAtBottom) surface.scrollToBottom();
  }, INITIAL_FIT_DELAY_MS);
  return () => window.clearTimeout(timer);
}

/**
 * The xterm surface for one terminal, built inside `mountRef`.
 *
 * Built asynchronously (fonts load first so the grid is measured with the
 * faces that will render), so this is null until it is ready. A new
 * `terminalKey` tears the old surface down and builds a fresh one; resizing
 * the panel is the surface's own job (it observes its mount).
 */
export function useTerminalSurface(
  mountRef: RefObject<HTMLDivElement | null>,
  terminalKey: string,
  handlers: TerminalSurfaceHandlers,
): TerminalSurface | null {
  const [surface, setSurface] = useState<TerminalSurface | null>(null);
  const onData = useEffectEvent(handlers.onData);
  const onResize = useEffectEvent(handlers.onResize);
  const onCopy = useEffectEvent(handlers.onCopy);
  const beforeKey = useEffectEvent(handlers.beforeKey);
  const onLinkActivate = useEffectEvent(handlers.onLinkActivate);
  const onSelectionChange = useEffectEvent(handlers.onSelectionChange);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let cancelled = false;
    let built: TerminalSurface | null = null;
    let cleanups: Array<() => void> = [];

    TerminalSurface.create(mount, {
      theme: terminalThemeFromApp(mount),
      onData: (data) => onData(data),
      onResize: (cols, rows) => onResize(cols, rows),
      onCopy: (text) => onCopy(text),
      beforeKey: (event) => beforeKey(event),
      onLinkActivate: (text, event) => onLinkActivate(text, event),
      onSelectionChange: (hasSelection) => onSelectionChange(hasSelection),
    })
      .then((created) => {
        if (cancelled) {
          created.dispose();
          return;
        }
        built = created;
        // The theme may have flipped while fonts were loading.
        created.setTheme(terminalThemeFromApp(mount));
        cleanups = [followAppTheme(created, mount), settleInitialFit(created)];
        setSurface(created);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : "Unable to start the terminal";
        mount.textContent = `${message} — close and reopen the terminal to retry.`;
      });

    return () => {
      cancelled = true;
      for (const cleanup of cleanups) cleanup();
      built?.dispose();
      setSurface(null);
    };
  }, [mountRef, terminalKey]);

  return surface;
}
