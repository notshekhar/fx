import { useCallback, type MouseEvent } from "react";
import { isClickBelowInput } from "../clickBelowInput";
import type { MessagesTimelineProps } from "./timelineProps";

/** A click on the blank canvas below the input puts the caret in it. */
export function useFocusInputBelow({
  onFocusInput,
  composerDock = null,
}: Pick<MessagesTimelineProps, "onFocusInput" | "composerDock">) {
  return useCallback(
    (event: MouseEvent) => {
      const { button, clientY, target } = event;
      const click = { button, clientY, offsetX: event.nativeEvent.offsetX, target };
      if (!onFocusInput || !isClickBelowInput(click, composerDock)) return;
      // Kept from moving focus to the canvas, so the input's focus sticks.
      event.preventDefault();
      onFocusInput();
    },
    [composerDock, onFocusInput],
  );
}
