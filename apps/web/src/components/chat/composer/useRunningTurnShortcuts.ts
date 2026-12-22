import { useEffect } from "react";
import { isCommandPaletteOpen } from "../../../commandPaletteBus";
import { hasSubmitModifier, resolveGlobalRunningTurnShortcutAction } from "../../../composer-logic";
import { isFileEditorFocused } from "../../../lib/fileEditorFocus";
import { isTerminalFocused } from "../../../lib/terminalFocus";
import { hasBlockingOverlay, isEditableShortcutTarget, isFloatingLayerOpen } from "./floatingLayers";
import type { ChatComposerProps } from "./types";
import type { ComposerModel } from "./useComposerModel";
import type { ComposerStatus } from "./useComposerStatus";
import type { ComposerSubmit } from "./useComposerSubmit";

/** Escape and ⌘↵ from anywhere in the window while the agent works. */
export function useRunningTurnShortcuts({
  props,
  model,
  status,
  submit,
  isComposerModelPickerOpen,
  isStashMenuOpen,
}: {
  props: ChatComposerProps;
  model: ComposerModel;
  status: ComposerStatus;
  submit: ComposerSubmit;
  isComposerModelPickerOpen: boolean;
  isStashMenuOpen: boolean;
}): void {
  const { activePendingProgress, activeThreadId, pendingUserInputs, phase } = props;
  const { projectSelectionRequired } = props;
  const { noProviderAvailable } = model;
  const { isComposerApprovalState, isSendDisabled, queuedCount } = status;
  const { interruptFromEscape, sendQueuedNow } = submit;

  useEffect(() => {
    if (phase !== "running") return;
    // Bubble phase so dialogs, popovers, command palette, file editor
    // dismissal, inline edits, and the focused composer editor handle Esc / ⌘↵
    // first.
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Enter") return;
      const action = resolveGlobalRunningTurnShortcutAction({
        key: event.key,
        defaultPrevented: event.defaultPrevented,
        isComposing: event.isComposing || event.keyCode === 229,
        submitModifier: hasSubmitModifier(event),
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        isRunning: phase === "running",
        hasQueuedMessages: queuedCount > 0,
        canSendQueued: Boolean(activeThreadId) && !noProviderAvailable && !isSendDisabled,
        hasBlockingOverlay:
          isFloatingLayerOpen() ||
          hasBlockingOverlay({
            isComposerApprovalState,
            pendingUserInputCount: pendingUserInputs.length,
            activePendingProgress,
            projectSelectionRequired,
            isComposerModelPickerOpen,
            isStashMenuOpen,
          }),
        isEditableTarget: isEditableShortcutTarget(event),
        isTerminalFocused: isTerminalFocused(),
        isFileEditorFocused: isFileEditorFocused(),
        isCommandPaletteOpen: isCommandPaletteOpen(),
      });
      if (action === "ignore") return;
      event.preventDefault();
      event.stopPropagation();
      if (action === "send-queued") {
        sendQueuedNow(event);
        return;
      }
      interruptFromEscape();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [
    activePendingProgress,
    activeThreadId,
    interruptFromEscape,
    isComposerApprovalState,
    isComposerModelPickerOpen,
    isSendDisabled,
    isStashMenuOpen,
    noProviderAvailable,
    pendingUserInputs.length,
    phase,
    projectSelectionRequired,
    queuedCount,
    sendQueuedNow,
  ]);
}
