/** Shortcuts that work on every page. */
import type { KeybindingCommand, ResolvedKeybindingsConfig } from "@loop/contracts";
import { useEffect, useRef } from "react";

import { resolveShortcutCommand } from "../keybindings";

/** In Settings → Keybindings, pressing a shortcut records it. */
const isRecording = ({ target }: KeyboardEvent) => target instanceof HTMLElement && target.closest("[data-keybinding-capture]") !== null;

export function useAppShortcuts(keybindings: ResolvedKeybindingsConfig, commands: Partial<Record<KeybindingCommand, () => void>>): void {
  const latest = useRef(commands);
  useEffect(() => {
    latest.current = commands;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isRecording(event)) return;
      const command = resolveShortcutCommand(event, keybindings);
      const run = command === null ? undefined : latest.current[command];
      if (!run) return;
      event.preventDefault();
      event.stopPropagation();
      run();
    };
    // Capture before focused editors consume commands such as Mod+B for rich-text formatting.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [keybindings]);
}
