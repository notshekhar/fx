import { useCallback, useEffect, useRef, useState } from "react";
import { isCommandPaletteOpen } from "../../../commandPaletteBus";
import { resolveShortcutCommand } from "../../../keybindings";
import { isWorkbenchFocused } from "../../../lib/workbenchFocus";
import { isFileEditorFocused } from "../../../lib/fileEditorFocus";
import { isTerminalFocused } from "../../../lib/terminalFocus";
import { type PromptStashEntry, usePromptStashStore } from "../../../promptStashStore";
import { stashToast } from "./stashToast";
import type { ChatComposerProps } from "./types";
import type { ComposerDraft } from "./useComposerDraft";
import type { ComposerInputState } from "./useComposerInputState";
import type { ComposerStatus } from "./useComposerStatus";
import { useRestoreStashEntry } from "./useRestoreStashEntry";
import { useStashCurrentPrompt } from "./useStashCurrentPrompt";

/**
 * Prompt stash (⌘S). One global queue: stashed prompts carry only text +
 * images so they can be restored into any thread or provider — stash, switch,
 * restore is the whole point.
 */
export function usePromptStash({
  props,
  draft,
  status,
  input,
  composerMenuOpen,
  isComposerModelPickerOpen,
}: {
  props: ChatComposerProps;
  draft: ComposerDraft;
  status: ComposerStatus;
  input: ComposerInputState;
  composerMenuOpen: boolean;
  isComposerModelPickerOpen: boolean;
}) {
  const stashQueue = usePromptStashStore((state) => state.entries);
  const takeStashEntry = usePromptStashStore((state) => state.takeEntry);
  const [isStashMenuOpen, setIsStashMenuOpen] = useState(false);
  const { stashPulse, pulseStashBadge } = useStashBadgePulse();
  const { prompt } = draft;

  const closeStashMenu = useCallback(() => setIsStashMenuOpen(false), []);
  const toggleStashMenu = useCallback(() => {
    setIsStashMenuOpen((open) => !open);
  }, []);
  const restoreStashEntry = useRestoreStashEntry({ props, draft, input, closeStashMenu });
  const deleteStashEntry = useCallback(
    (entry: PromptStashEntry) => {
      const { durable } = takeStashEntry(entry.id);
      if (!durable) {
        stashToast(
          "warning",
          "Stash entry may come back",
          "Browser storage rejected the delete, so this prompt could reappear after a reload.",
        );
      }
    },
    [takeStashEntry],
  );
  const stashCurrentPrompt = useStashCurrentPrompt({
    props,
    draft,
    input,
    toggleStashMenu,
    pulseStashBadge,
  });

  // Close the stash menu whenever the trigger-driven command menu opens so
  // the two popovers never stack in the same layer, and when the user
  // resumes typing (the menu is a transient picker, not a panel).
  useEffect(() => {
    if (composerMenuOpen) {
      setIsStashMenuOpen(false);
    }
  }, [composerMenuOpen]);
  useEffect(() => {
    setIsStashMenuOpen(false);
  }, [prompt]);

  useStashShortcut({ props, status, isComposerModelPickerOpen, stashCurrentPrompt });

  return {
    stashQueue,
    stashPulse,
    isStashMenuOpen,
    closeStashMenu,
    toggleStashMenu,
    restoreStashEntry,
    deleteStashEntry,
  };
}

export type PromptStash = ReturnType<typeof usePromptStash>;

/** Briefly highlights the badge so the save registers without a flourish. */
function useStashBadgePulse() {
  const [stashPulse, setStashPulse] = useState<{ key: number; active: boolean }>({
    key: 0,
    active: false,
  });
  const stashPulseKeyRef = useRef(0);
  const stashPulseTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (stashPulseTimeoutRef.current !== null) {
        window.clearTimeout(stashPulseTimeoutRef.current);
      }
    };
  }, []);

  const pulseStashBadge = useCallback(() => {
    stashPulseKeyRef.current += 1;
    setStashPulse({ key: stashPulseKeyRef.current, active: true });
    if (stashPulseTimeoutRef.current !== null) {
      window.clearTimeout(stashPulseTimeoutRef.current);
    }
    stashPulseTimeoutRef.current = window.setTimeout(() => {
      stashPulseTimeoutRef.current = null;
      setStashPulse((current) => ({ ...current, active: false }));
    }, 1200);
  }, []);

  return { stashPulse, pulseStashBadge };
}

function useStashShortcut({
  props,
  status,
  isComposerModelPickerOpen,
  stashCurrentPrompt,
}: {
  props: ChatComposerProps;
  status: ComposerStatus;
  isComposerModelPickerOpen: boolean;
  stashCurrentPrompt: () => Promise<void>;
}): void {
  const { activePendingProgress, keybindings, pendingUserInputs, projectSelectionRequired } = props;
  const { isComposerApprovalState } = status;

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => {
      const command = resolveShortcutCommand(event, keybindings, {
        context: {
          modelPickerOpen: isComposerModelPickerOpen,
          terminalFocus: isTerminalFocused(),
        },
      });
      if (command !== "composer.stash") return;
      // An editable file pane owns `mod+s` while it has the caret — there it
      // means "save this file". This handler runs on `window` in the capture
      // phase, ahead of everything the pane could listen on, so yielding here
      // is the only way the editor ever sees the keystroke.
      // The database panel saves a table's changes with it, the API panel a request.
      if (isFileEditorFocused() || isWorkbenchFocused()) return;
      // Always claim the shortcut so the browser save dialog never opens,
      // even when the composer is in a state that can't stash.
      event.preventDefault();
      event.stopPropagation();
      if (
        isCommandPaletteOpen() ||
        isComposerApprovalState ||
        pendingUserInputs.length > 0 ||
        projectSelectionRequired ||
        activePendingProgress !== null
      ) {
        return;
      }
      void stashCurrentPrompt();
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [
    activePendingProgress,
    isComposerApprovalState,
    isComposerModelPickerOpen,
    keybindings,
    pendingUserInputs.length,
    projectSelectionRequired,
    stashCurrentPrompt,
  ]);
}
