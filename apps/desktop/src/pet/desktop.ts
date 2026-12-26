/**
 * What the pet can know about the desktop. On macOS its own addon tells
 * (native/desktop.mm). Elsewhere it knows of no other windows, and stands on
 * the taskbar's edge and the bottom of the screen.
 */
import { loadAddon } from "../window/nativeAddon.js";
import type { Box, SeenWindow } from "./surfaces.js";

export type MouseNews = (kind: "tap" | "wheel", value: number) => void;

export interface Desktop {
  dock(): Box | null;
  /** Front to back; null where nobody can tell. */
  windows(): (SeenWindow & { readonly isOurs: boolean })[] | null;
  /** Clicks and turns of the wheel, wherever they land. `tap` tells the button: 0 left, 1 right, 2 middle. */
  listen(onMouse: MouseNews): void;
  unlisten(): void;
  /** Keeps a window on the screen when oren itself is hidden. */
  stayShown(windowHandle: Buffer): void;
}

const UNKNOWN: Desktop = { dock: () => null, windows: () => null, listen: () => {}, unlisten: () => {}, stayShown: () => {} };

/** `addonPath` is where build.ts put native/desktop.mm. */
export function openDesktop(addonPath: string): Desktop {
  if (process.platform !== "darwin") return UNKNOWN;
  try {
    return loadAddon<Desktop>(addonPath);
  } catch (error) {
    console.error(`[oren pet] cannot see the desktop: ${String(error)}`);
    return UNKNOWN;
  }
}
