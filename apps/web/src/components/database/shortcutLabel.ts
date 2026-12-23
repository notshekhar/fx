import { isMacPlatform } from "~/lib/utils";

const isMac = isMacPlatform(typeof navigator === "undefined" ? "" : navigator.platform);

/** `⌘S` on macOS, `Ctrl+S` elsewhere; `shift` for `⌘⇧S`. */
export function modLabel(key: string, shift = false): string {
  return isMac ? `⌘${shift ? "⇧" : ""}${key}` : `Ctrl+${shift ? "Shift+" : ""}${key}`;
}

/** The key that is ⌘ on macOS and Ctrl elsewhere. */
export function hasMod(event: { readonly metaKey: boolean; readonly ctrlKey: boolean }): boolean {
  return isMac ? event.metaKey : event.ctrlKey;
}
