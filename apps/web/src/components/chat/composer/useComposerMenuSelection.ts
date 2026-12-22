import { type RefObject, useCallback, useRef } from "react";
import { serializeComposerFileLink } from "@loop/shared/composerFileLink";
import { contextLinkText } from "@loop/transcript";
import type { ComposerCommandItem } from "../ComposerCommandMenu";
import type { ComposerCommandMenuState } from "./useComposerCommandMenu";
import type { ComposerInputState } from "./useComposerInputState";
import type { ComposerPromptEditing } from "./useComposerPromptEditing";

/** What the menu's arrows, hover and pick do. */
export function useComposerMenuSelection({
  editing,
  input,
  menu,
  attachFromPickerRef,
  onNewThread,
  openModelPicker,
}: {
  editing: ComposerPromptEditing;
  input: ComposerInputState;
  menu: ComposerCommandMenuState;
  attachFromPickerRef: RefObject<() => void>;
  onNewThread: (() => void) | undefined;
  openModelPicker: () => void;
}) {
  const { applyPromptReplacement, resolveActiveComposerTrigger } = editing;
  const { composerMenuItems, composerMenuSearchKey } = menu;
  const {
    composerHighlightedItemId,
    setComposerHighlightedItemId,
    setComposerHighlightedSearchKey,
  } = input;
  const composerSelectLockRef = useRef(false);

  const onSelectComposerItem = useCallback(
    (item: ComposerCommandItem) => {
      if (composerSelectLockRef.current) return;
      composerSelectLockRef.current = true;
      window.requestAnimationFrame(() => {
        composerSelectLockRef.current = false;
      });
      const { snapshot, trigger } = resolveActiveComposerTrigger();
      if (!trigger) return;

      /** Puts `replacement` where the typed trigger is. */
      const replaceTrigger = (
        replacement: string,
        options?: { rangeEnd?: number; focusEditorAfterReplace?: boolean },
      ): boolean => {
        const { rangeEnd = trigger.rangeEnd, ...replaceOptions } = options ?? {};
        const applied = applyPromptReplacement(trigger.rangeStart, rangeEnd, replacement, {
          expectedText: snapshot.value.slice(trigger.rangeStart, rangeEnd),
          ...replaceOptions,
        });
        if (applied) setComposerHighlightedItemId(null);
        return applied;
      };

      if (item.type !== "slash-command") {
        const replacement = replacementTextOf(item);
        const rangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        replaceTrigger(replacement, { rangeEnd });
        return;
      }
      switch (item.command) {
        case "goal":
          replaceTrigger("/goal ");
          return;
        case "attach":
          if (replaceTrigger("")) attachFromPickerRef.current();
          return;
        case "model":
          if (replaceTrigger("", { focusEditorAfterReplace: false })) openModelPicker();
          return;
        default:
          // `/clear` does not edit the prompt, so the typed text is cleared
          // first — leaving it behind would send it to the new thread.
          replaceTrigger("");
          onNewThread?.();
      }
    },
    [
      applyPromptReplacement,
      attachFromPickerRef,
      openModelPicker,
      resolveActiveComposerTrigger,
      setComposerHighlightedItemId,
    ],
  );

  const onComposerMenuItemHighlighted = useCallback(
    (itemId: string | null) => {
      setComposerHighlightedItemId(itemId);
      setComposerHighlightedSearchKey(composerMenuSearchKey);
    },
    [composerMenuSearchKey, setComposerHighlightedItemId, setComposerHighlightedSearchKey],
  );

  const nudgeComposerMenuHighlight = useCallback(
    (key: "ArrowDown" | "ArrowUp") => {
      if (composerMenuItems.length === 0) return;
      const highlightedIndex = composerMenuItems.findIndex(
        (item) => item.id === composerHighlightedItemId,
      );
      const normalizedIndex =
        highlightedIndex >= 0 ? highlightedIndex : key === "ArrowDown" ? -1 : 0;
      const offset = key === "ArrowDown" ? 1 : -1;
      const nextIndex =
        (normalizedIndex + offset + composerMenuItems.length) % composerMenuItems.length;
      const nextItem = composerMenuItems[nextIndex];
      setComposerHighlightedItemId(nextItem?.id ?? null);
    },
    [composerHighlightedItemId, composerMenuItems, setComposerHighlightedItemId],
  );

  return { onSelectComposerItem, onComposerMenuItemHighlighted, nudgeComposerMenuHighlight };
}

export type ComposerMenuSelection = ReturnType<typeof useComposerMenuSelection>;

/** The text a picked row leaves in the prompt, with the space to type on after it. */
function replacementTextOf(item: Exclude<ComposerCommandItem, { type: "slash-command" }>): string {
  switch (item.type) {
    case "path":
      return `${serializeComposerFileLink(item.path)} `;
    case "context":
      return `${contextLinkText(item.ref, item.label)} `;
    case "provider-slash-command":
      return `/${item.command.name} `;
    case "skill":
      return `$${item.skill.name} `;
  }
}

const extendReplacementRangeForTrailingSpace = (
  text: string,
  rangeEnd: number,
  replacement: string,
): number => {
  if (!replacement.endsWith(" ")) {
    return rangeEnd;
  }
  return text[rangeEnd] === " " ? rangeEnd + 1 : rangeEnd;
};
