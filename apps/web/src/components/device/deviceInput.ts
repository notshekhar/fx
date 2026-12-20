/**
 * What a pointer gesture or a key press on the Device panel's screen means
 * for the device. Kept apart from the component so it is tested on its own.
 */
import type { ScreenPoint } from "~/loop/devices";

/** Movement under this many CSS pixels is a tap that wobbled, not a swipe. */
const TAP_SLOP_PX = 6;
/** Held this long without moving, a tap becomes a long press. */
const LONG_PRESS_MS = 500;
const MIN_SWIPE_MS = 80;
const MAX_SWIPE_MS = 2000;

export type Gesture =
  | { readonly kind: "tap"; readonly point: ScreenPoint }
  /** A drag; a long press is a drag that stays in place. */
  | { readonly kind: "swipe"; readonly from: ScreenPoint; readonly to: ScreenPoint; readonly durationMs: number };

export interface PointerSample {
  /** Client coordinates. */
  readonly clientX: number;
  readonly clientY: number;
  readonly time: number;
}

export interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A client point as a fraction of the drawn screen, clamped to it. */
export function screenPoint(sample: PointerSample, rect: ScreenRect): ScreenPoint {
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return { x: clamp((sample.clientX - rect.left) / rect.width), y: clamp((sample.clientY - rect.top) / rect.height) };
}

export function gestureOf(start: PointerSample, end: PointerSample, rect: ScreenRect): Gesture {
  const moved = Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY);
  const elapsed = end.time - start.time;
  const from = screenPoint(start, rect);
  if (moved < TAP_SLOP_PX) {
    if (elapsed < LONG_PRESS_MS) return { kind: "tap", point: from };
    return { kind: "swipe", from, to: from, durationMs: Math.min(MAX_SWIPE_MS, elapsed) };
  }
  const durationMs = Math.min(MAX_SWIPE_MS, Math.max(MIN_SWIPE_MS, elapsed));
  return { kind: "swipe", from, to: screenPoint(end, rect), durationMs };
}

export interface KeyLike {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
}

/**
 * The text a key press types on the device: a printable character, "\n" for
 * Return, "\b" for Delete; null for shortcuts and keys a device has no use for.
 */
export function textForKey(event: KeyLike): string | null {
  if (event.metaKey || event.ctrlKey) return null;
  if (event.key === "Enter") return "\n";
  if (event.key === "Backspace") return "\b";
  if (event.key === "Tab") return "\t";
  return event.key.length === 1 ? event.key : null;
}
