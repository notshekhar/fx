import { useCallback } from "react";
import { hydrateImagesFromPersisted } from "../../../composerDraftStore";
import { collapseExpandedComposerCursor } from "../../../composer-logic";
import { type PromptStashEntry, usePromptStashStore } from "../../../promptStashStore";
import { toastManager } from "../../ui/toast";
import { missingImageReasons, promptWithStash, restorableAttachments } from "./restoreStash";
import { stashToast } from "./stashToast";
import type { ChatComposerProps } from "./types";
import type { ComposerDraft } from "./useComposerDraft";
import type { ComposerInputState } from "./useComposerInputState";

/** Puts a stashed prompt back into the composer, after whatever is already there. */
export function useRestoreStashEntry({
  props,
  draft,
  input,
  closeStashMenu,
}: {
  props: Pick<ChatComposerProps, "composerImagesRef" | "promptRef">;
  draft: ComposerDraft;
  input: ComposerInputState;
  closeStashMenu: () => void;
}): (entry: PromptStashEntry) => void {
  const takeStashEntry = usePromptStashStore((state) => state.takeEntry);
  const { composerImagesRef, promptRef } = props;
  const { addComposerImagesToDraft, setPrompt } = draft;
  const { composerEditorRef, setComposerCursor, setComposerTrigger } = input;

  return useCallback(
    (entry: PromptStashEntry) => {
      // Remove first so a double activation (click + Enter) can't restore twice.
      const { entry: taken, durable } = takeStashEntry(entry.id);
      if (!taken) return;
      if (!durable) {
        stashToast(
          "warning",
          "Restored prompt may reappear in the stash",
          "Browser storage rejected the update, so this entry could still be there after a reload.",
        );
      }
      closeStashMenu();

      const nextPrompt = promptWithStash(promptRef.current, entry.prompt);
      const promptChanged = nextPrompt !== promptRef.current;
      if (promptChanged) {
        promptRef.current = nextPrompt;
        setPrompt(nextPrompt);
        setComposerCursor(collapseExpandedComposerCursor(nextPrompt, nextPrompt.length));
        setComposerTrigger(null);
      }

      const { restorable, unrestoredImageNames } = restorableAttachments(
        entry.attachments,
        composerImagesRef.current,
      );
      const restoredImages = hydrateImagesFromPersisted(restorable);
      if (restoredImages.length > 0) addComposerImagesToDraft(restoredImages);

      // Deliberately no model/provider restore: the stash exists to carry a
      // prompt across threads and providers, so whatever the composer has
      // selected right now stays selected.

      const reasons = missingImageReasons(entry, unrestoredImageNames);
      if (reasons.length > 0) {
        toastManager.add({
          type: "warning",
          title: "Some images were not restored",
          description: reasons.join(" "),
        });
      }

      // Only yank the caret to the end when text was actually inserted;
      // restoring images alone should leave the user where they were typing.
      if (promptChanged) {
        window.requestAnimationFrame(() => {
          composerEditorRef.current?.focusAtEnd();
        });
      }
    },
    [
      addComposerImagesToDraft,
      closeStashMenu,
      composerEditorRef,
      composerImagesRef,
      promptRef,
      setComposerCursor,
      setComposerTrigger,
      setPrompt,
      takeStashEntry,
    ],
  );
}
