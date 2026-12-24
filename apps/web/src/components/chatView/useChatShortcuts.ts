import { useEffect, useRef } from "react";
import { clearInputLift, liftInputForReply } from "../chat/liveEnd";
import { resolveShortcutCommand } from "../../keybindings";
import { isEditingPrompt } from "../../lib/composerFocus";
import { isWorkbenchFocused } from "../../lib/workbenchFocus";
import { isTerminalFocused } from "../../lib/terminalFocus";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { shouldTypeToFocusComposer } from "./typeToFocus";
import { terminalActionOfCommand, dispatchTerminalAction } from "../../terminal/terminalActionBus";
import type { ChatPreferences } from "./useChatPreferences";
import type { ComposerHandles } from "./useComposerHandles";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelCommands } from "./rightPanelCommands";
import type { RightPanelSurfaces } from "./useRightPanelSurfaces";
import type { TimelineScroll } from "./useTimelineScroll";

/** The page's keyboard shortcuts, and typing anywhere to write in the composer. */
export function useChatShortcuts({
  prefs,
  composer,
  thread,
  surfaces,
  panelCommands,
  scroll,
}: {
  prefs: ChatPreferences;
  composer: ComposerHandles;
  thread: ActiveThreadState;
  surfaces: RightPanelSurfaces;
  panelCommands: RightPanelCommands;
  scroll: TimelineScroll;
}) {
  const { keybindings } = prefs;
  const { composerRef, focusComposer } = composer;
  const { activeThreadId } = thread;
  const { toggleTerminal, onToggleDiff } = surfaces;
  const { legendListRef, scrollToEnd } = scroll;

  // Made anew on every render; the listener below stays the same.
  const latestPanelCommands = useRef(panelCommands);
  useEffect(() => {
    latestPanelCommands.current = panelCommands;
  });

  // ⌘L's lift belongs to the thread it was pressed in.
  useEffect(() => {
    clearInputLift(legendListRef.current);
  }, [activeThreadId, legendListRef]);

  useEffect(() => {
    /** What works on a new thread too, before its first message. */
    const handleAnywhere = (event: globalThis.KeyboardEvent): boolean => {
      const command = resolveShortcutCommand(event, keybindings, {
        context: {
          modelPickerOpen: composerRef.current?.isModelPickerOpen() ?? false,
          terminalFocus: isTerminalFocused(),
          promptEditing: isEditingPrompt() || isWorkbenchFocused(),
        },
      });
      const panelCommand = command === null ? undefined : latestPanelCommands.current[command];
      if (!panelCommand && command !== "chat.reply" && command !== "chat.follow") return false;
      event.preventDefault();
      event.stopPropagation();
      if (panelCommand) {
        panelCommand();
        return true;
      }
      if (command === "chat.follow") {
        scrollToEnd(true);
        return true;
      }
      // Down to the input, lifted off the window's bottom edge so it reads as
      // the place to type.
      focusComposer();
      liftInputForReply(legendListRef.current, document.activeElement);
      return true;
    };
    const handler = (event: globalThis.KeyboardEvent) => {
      if (isCommandPaletteOpen() || event.defaultPrevented) return;
      // A new thread has no id until its first message, and the input still
      // says "⌘L to reply · ⌘↓ to follow" there, with the panel beside it.
      if (handleAnywhere(event)) return;
      if (!activeThreadId) return;
      const shortcutContext = {
        modelPickerOpen: composerRef.current?.isModelPickerOpen() ?? false,
        terminalFocus: isTerminalFocused(),
        promptEditing: isEditingPrompt() || isWorkbenchFocused(),
      };

      if (!shortcutContext.modelPickerOpen && shouldTypeToFocusComposer(event)) {
        if (composerRef.current?.insertTextAtEnd(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
      }

      const command = resolveShortcutCommand(event, keybindings, {
        context: shortcutContext,
      });
      if (!command) return;

      if (command === "terminal.toggle") {
        event.preventDefault();
        event.stopPropagation();
        toggleTerminal();
        return;
      }

      const terminalAction = terminalActionOfCommand(command);
      if (terminalAction) {
        event.preventDefault();
        event.stopPropagation();
        dispatchTerminalAction(terminalAction);
        return;
      }

      if (command === "diff.toggle") {
        event.preventDefault();
        event.stopPropagation();
        onToggleDiff();
        return;
      }

      if (command === "modelPicker.toggle") {
        event.preventDefault();
        event.stopPropagation();
        composerRef.current?.toggleModelPicker();
        return;
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [
    legendListRef,
    activeThreadId,
    keybindings,
    onToggleDiff,
    toggleTerminal,
    composerRef,
    focusComposer,
    scrollToEnd,
  ]);
}
