/**
 * Keeps the title bar level with the macOS traffic lights at any page zoom.
 *
 * ⌘+ and ⌘− scale every CSS pixel, but the traffic lights are the window's
 * own and stay put. So the title bar's height and the inset past the lights
 * are written as CSS pixels × `--chrome-scale`, and this keeps that variable
 * at 1 / zoom — the same size on screen at every zoom level.
 */
import { useEffect } from "react";

import { loopWindow } from "../loop/transport";

/** The variable index.css multiplies the title bar's sizes by. */
const CHROME_SCALE_VARIABLE = "--chrome-scale";

export function chromeScaleFor(zoomFactor: number): number {
  return Number.isFinite(zoomFactor) && zoomFactor > 0 ? 1 / zoomFactor : 1;
}

/** Installs the scale while the desktop shell is mounted. Zooming fires `resize`. */
export function useTitleBarScale(enabled: boolean): void {
  useEffect(() => {
    const readZoom = loopWindow()?.zoomFactor;
    if (!enabled || !readZoom) return;
    const root = document.documentElement;
    const apply = () =>
      root.style.setProperty(CHROME_SCALE_VARIABLE, String(chromeScaleFor(readZoom())));
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      root.style.removeProperty(CHROME_SCALE_VARIABLE);
    };
  }, [enabled]);
}
