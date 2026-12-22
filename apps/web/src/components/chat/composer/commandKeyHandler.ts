import type { SubmitKey } from "@loop/contracts/settings";
import {
  hasSubmitModifier,
  resolveComposerEscapeAction,
  shouldSubmitComposerOnEnter,
} from "../../../composer-logic";
import { hasBlockingOverlay } from "./floatingLayers";
import type { ChatComposerProps } from "./types";
import type { ComposerCommandMenuState } from "./useComposerCommandMenu";
import type { ComposerMenuSelection } from "./useComposerMenuSelection";
import type { ComposerPromptEditing } from "./useComposerPromptEditing";
import type { ComposerStatus } from "./useComposerStatus";
import type { ComposerSubmit } from "./useComposerSubmit";

/** The keys the editor hands over: they steer an open menu, send, or stop the turn. */
export function makeCommandKeyHandler({
  props,
  status,
  editing,
  menu,
  selection,
  submit,
  submitKey,
  isComposerModelPickerOpen,
  isStashMenuOpen,
}: {
  props: ChatComposerProps;
  status: ComposerStatus;
  editing: ComposerPromptEditing;
  menu: ComposerCommandMenuState;
  selection: ComposerMenuSelection;
  submit: ComposerSubmit;
  submitKey: SubmitKey;
  isComposerModelPickerOpen: boolean;
  isStashMenuOpen: boolean;
}) {
  const { activePendingProgress, pendingUserInputs, phase, projectSelectionRequired } = props;
  const { composerSendState, isComposerApprovalState } = status;
  const { resolveActiveComposerTrigger } = editing;
  const { activeComposerMenuItemRef, composerMenuItemsRef, composerMenuOpenRef } = menu;
  const { nudgeComposerMenuHighlight, onSelectComposerItem } = selection;
  const { interruptFromEscape, submitComposer } = submit;

  /** Escape while the agent is working — see `resolveComposerEscapeAction`. */
  const handleComposerEscape = (): boolean => {
    const action = resolveComposerEscapeAction({
      isRunning: phase === "running",
      hasBlockingOverlay: hasBlockingOverlay({
        isComposerApprovalState,
        pendingUserInputCount: pendingUserInputs.length,
        activePendingProgress,
        projectSelectionRequired,
        isComposerModelPickerOpen,
        isStashMenuOpen,
      }),
      hasSendableContent: composerSendState.hasSendableContent,
    });
    if (action === "ignore") return false;
    if (action === "queue") {
      // The same path Enter takes, and while a turn is running that path is a
      // queue — so this lands in the strip above the composer, not on the model.
      submitComposer();
      return true;
    }
    interruptFromEscape();
    return true;
  };

  return (
    key: "ArrowDown" | "ArrowUp" | "Enter" | "Tab" | "Escape",
    event: KeyboardEvent,
  ) => {
    const { trigger } = resolveActiveComposerTrigger();
    const menuIsActive = composerMenuOpenRef.current || trigger !== null;
    if (menuIsActive) {
      const currentItems = composerMenuItemsRef.current;
      const selectedItem = activeComposerMenuItemRef.current ?? currentItems[0];
      if (key === "ArrowDown" && currentItems.length > 0) {
        nudgeComposerMenuHighlight("ArrowDown");
        return true;
      }
      if (key === "ArrowUp" && currentItems.length > 0) {
        nudgeComposerMenuHighlight("ArrowUp");
        return true;
      }
      if ((key === "Enter" || key === "Tab") && selectedItem) {
        onSelectComposerItem(selectedItem);
        return true;
      }
      // The trigger menu closes on Escape; the turn is not the user's target
      // while a picker is open in front of them.
      if (key === "Escape") return false;
    }
    if (
      key === "Enter" &&
      shouldSubmitComposerOnEnter({
        submitKey,
        shiftKey: event.shiftKey,
        submitModifier: hasSubmitModifier(event),
      })
    ) {
      submitComposer();
      return true;
    }
    if (key === "Escape") {
      return handleComposerEscape();
    }
    return false;
  };
}
