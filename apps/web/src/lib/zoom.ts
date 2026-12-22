/**
 * Two zooms, the way an editor has them:
 *
 * - The canvas — the conversation and its input — follows ⌘+ / ⌘− / ⌘0,
 *   like a page in a browser. It is a CSS `zoom` on each row and on the
 *   input (`--canvas-zoom`, index.css), so the scroller, its scrollbar and
 *   the minimap keep their size and the list's scroll math stays in one unit.
 * - The interface — sidebar, title bar, footer, menus — sits at one fixed
 *   size, the page zoom oren was used at (Chromium level −0.5). Settings can
 *   make it smaller, never larger.
 */
import { useSyncExternalStore } from "react";

import { loopWindow } from "../loop/transport";

/** Chrome's zoom ladder, which ⌘+ / ⌘− walk. */
export const CANVAS_ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;

/** The interface at its default size: Chromium zoom level −0.5. */
export const INTERFACE_BASE_ZOOM = 1.2 ** -0.5;
/** Interface sizes on offer, relative to the default; none above it. */
export const INTERFACE_SCALES = [1, 0.9, 0.8, 0.75, 0.67] as const;

const CANVAS_KEY = "oren.canvasZoom";
const INTERFACE_KEY = "oren.interfaceScale";

function readNumber(key: string, allowed: readonly number[], fallback: number): number {
  try {
    const value = Number(localStorage.getItem(key));
    return allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Private mode or full storage: the zoom still applies, just not next launch.
  }
}

let canvasZoom = readNumber(CANVAS_KEY, CANVAS_ZOOM_STEPS, 1);
let interfaceScale = readNumber(INTERFACE_KEY, INTERFACE_SCALES, 1);
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function applyCanvas(): void {
  document.documentElement.style.setProperty("--canvas-zoom", String(canvasZoom));
}

function applyInterface(): void {
  loopWindow()?.setInterfaceZoom?.(INTERFACE_BASE_ZOOM * interfaceScale);
}

/** The next step up or down the ladder from `current`. */
export function nextCanvasZoom(current: number, step: "in" | "out" | "reset"): number {
  if (step === "reset") return 1;
  if (step === "in") return CANVAS_ZOOM_STEPS.find((value) => value > current + 1e-6) ?? current;
  return [...CANVAS_ZOOM_STEPS].reverse().find((value) => value < current - 1e-6) ?? current;
}

export function setCanvasZoom(value: number): void {
  if (value === canvasZoom) return;
  canvasZoom = value;
  write(CANVAS_KEY, value);
  applyCanvas();
  notify();
}

export function setInterfaceScale(value: number): void {
  if (value === interfaceScale) return;
  interfaceScale = value;
  write(INTERFACE_KEY, value);
  applyInterface();
  notify();
}

let installed = false;
/** Applies both zooms and starts listening for ⌘+ / ⌘−. Once, at startup. */
export function installZoom(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  applyCanvas();
  applyInterface();
  loopWindow()?.onCanvasZoom?.((step) => setCanvasZoom(nextCanvasZoom(canvasZoom, step)));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInterfaceScale(): number {
  return useSyncExternalStore(subscribe, () => interfaceScale, () => 1);
}

export function useCanvasZoom(): number {
  return useSyncExternalStore(subscribe, () => canvasZoom, () => 1);
}
