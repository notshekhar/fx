import { useEffect } from "react";
import { clearInputLift, liftInputForReply } from "../chat/liveEnd";
import { resolveShortcutCommand } from "../../keybindings";
import { isEditingPrompt } from "../../lib/composerFocus";
import { isDatabasePanelFocused } from "../../lib/databasePanelFocus";
import { isTerminalFocused } from "../../lib/terminalFocus";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { shouldTypeToFocusComposer } from "./typeToFocus";
import { terminalActionOfCommand, dispatchTerminalAction } from "../../terminal/terminalActionBus";
import type { ChatPreferences } from "./useChatPreferences";
import type { ComposerHandles } from "./useComposerHandles";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelSurfaces } from "./useRightPanelSurfaces";
import type { TimelineScroll } from "./useTimelineScroll";

/** The page's keyboard shortcuts, and typing anywhere to write in the composer. */
export function useChatShortcuts({
  prefs,
  composer,
  thread,
  surfaces,
  scroll,
}: {
  prefs: ChatPreferences;
  composer: ComposerHandles;
  thread: ActiveThreadState;
  surfaces: RightPanelSurfaces;
  scroll: TimelineScroll;
}) {
  const { keybindings } = prefs;
  const { composerRef, focusComposer } = composer;
  const { activeThreadId } = thread;
  const { toggleRightPanel, toggleTerminal, onToggleDiff } = surfaces;
  const { legendListRef, scrollToEnd } = scroll;

  // ⌘L's lift belongs to the thread it was pressed in.
  useEffect(() => {
    clearInputLift(legendListRef.current);
  }, [activeThreadId, legendListRef]);

  useEffect(() => {
    const handleReplyOrFollow = (event: globalThis.KeyboardEvent): boolean => {
      const command = resolveShortcutCommand(event, keybindings, {
        context: {
          modelPickerOpen: composerRef.current?.isModelPickerOpen() ?? false,
          terminalFocus: isTerminalFocused(),
          promptEditing: isEditingPrompt() || isDatabasePanelFocused(),
        },
      });
      if (command !== "chat.reply" && command !== "chat.follow") return false;
      event.preventDefault();
      event.stopPropagation();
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
      // says "⌘L to reply · ⌘↓ to follow" there: those two work everywhere.
      if (handleReplyOrFollow(event)) return;
      if (!activeThreadId) return;
      const shortcutContext = {
        modelPickerOpen: composerRef.current?.isModelPickerOpen() ?? false,
        terminalFocus: isTerminalFocused(),
        promptEditing: isEditingPrompt() || isDatabasePanelFocused(),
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

      if (command === "rightPanel.toggle") {
        event.preventDefault();
        event.stopPropagation();
        toggleRightPanel();
        return;
      }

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
    toggleRightPanel,
    toggleTerminal,
    composerRef,
    focusComposer,
    scrollToEnd,
  ]);
}
