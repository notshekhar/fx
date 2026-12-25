/** A picture of oren's window as it is drawn right now, for the onboarding page to send its dots to. */
import type { BrowserWindow, Rectangle } from "electron";

export interface OrenPicture {
  /** Where the window's top left corner is, seen from the onboarding window's; everything in CSS pixels. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Blue, green, red and alpha of every pixel, row by row from the top. */
  readonly pixels: Uint8Array;
}

/** Null when the window gave no picture. */
export async function pictureOf(window: BrowserWindow, seenFrom: Rectangle): Promise<OrenPicture | null> {
  const { x, y, width, height } = window.getContentBounds();
  const photo = await window.webContents.capturePage();
  if (photo.isEmpty()) return null;
  const pixels = photo.resize({ width, height }).toBitmap();
  if (pixels.length !== width * height * 4) return null;
  return { x: x - seenFrom.x, y: y - seenFrom.y, width, height, pixels };
}
