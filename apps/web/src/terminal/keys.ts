/**
 * Editor-style chords a shell does not understand on its own, translated into
 * the bytes readline does: ⌥←/→ moves by word, ⌘←/→ to the line's ends, ⌘⌫
 * deletes to the line start, and ⌘K / Ctrl+L clears the screen.
 */
import type { ShortcutEventLike } from "../keybindings";
import { isMacPlatform } from "../lib/utils";

const WORD_BACKWARD = "\u001bb";
const WORD_FORWARD = "\u001bf";
const LINE_START = "\u0001";
const LINE_END = "\u0005";
const DELETE_TO_LINE_START = "\u0015";
/** Ctrl+L: the shell redraws its prompt on a cleared screen. */
export const TERMINAL_CLEAR_DATA = "\u000c";

function isKeydown(event: ShortcutEventLike): boolean {
  return event.type === undefined || event.type === "keydown";
}

function hasOnly(
  event: ShortcutEventLike,
  modifier: "metaKey" | "ctrlKey" | "altKey" | "shiftKey",
): boolean {
  return (["metaKey", "ctrlKey", "altKey", "shiftKey"] as const).every(
    (key) => event[key] === (key === modifier),
  );
}

export function isTerminalClearShortcut(
  event: ShortcutEventLike,
  platform = navigator.platform,
): boolean {
  if (!isKeydown(event)) return false;
  const key = event.key.toLowerCase();
  if (key === "l" && hasOnly(event, "ctrlKey")) return true;
  return isMacPlatform(platform) && key === "k" && hasOnly(event, "metaKey");
}

export function terminalDeleteShortcutData(
  event: ShortcutEventLike,
  platform = navigator.platform,
): string | null {
  if (!isKeydown(event) || !isMacPlatform(platform)) return null;
  if (event.key.toLowerCase() !== "backspace") return null;
  return hasOnly(event, "metaKey") ? DELETE_TO_LINE_START : null;
}

export function terminalNavigationShortcutData(
  event: ShortcutEventLike,
  platform = navigator.platform,
): string | null {
  if (!isKeydown(event) || event.shiftKey) return null;
  const key = event.key.toLowerCase();
  if (key !== "arrowleft" && key !== "arrowright") return null;

  const moveWord = key === "arrowleft" ? WORD_BACKWARD : WORD_FORWARD;
  const moveLine = key === "arrowleft" ? LINE_START : LINE_END;
  if (isMacPlatform(platform)) {
    if (hasOnly(event, "altKey")) return moveWord;
    if (hasOnly(event, "metaKey")) return moveLine;
    return null;
  }
  return hasOnly(event, "ctrlKey") || hasOnly(event, "altKey") ? moveWord : null;
}

/** The bytes a chord stands for, or null when the shell should get the key as typed. */
export function terminalChordData(event: ShortcutEventLike, platform?: string): string | null {
  return (
    terminalNavigationShortcutData(event, platform) ??
    terminalDeleteShortcutData(event, platform) ??
    (isTerminalClearShortcut(event, platform) ? TERMINAL_CLEAR_DATA : null)
  );
}
