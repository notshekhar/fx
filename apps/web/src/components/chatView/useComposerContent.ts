import { collapseExpandedComposerCursor } from "../../composer-logic";
import { useComposerDraftStore } from "../../composerDraftStore";
import { terminalContextKey, useTerminalContextStore } from "../../terminal/terminalContext";
import { cloneComposerImageForRetry } from "../ChatView.logic";
import type { ComposerSnapshot } from "./outgoingMessage";
import type { ComposerDraftActions } from "./threadActions";
import type { ComposerHandles } from "./useComposerHandles";
import type { ThreadSource } from "./useThreadSource";

/** Empties the composer when a message goes, and refills it when the send fails. */
export function useComposerContent({
  drafts,
  route,
  composer,
}: {
  drafts: ComposerDraftActions;
  route: ThreadSource;
  composer: ComposerHandles;
}) {
  const { composerDraftTarget } = route;
  const { promptRef, composerImagesRef, composerElementContextsRef, composerRef } = composer;

  const clearComposer = () => {
    promptRef.current = "";
    drafts.clearComposerDraftContent(composerDraftTarget);
    composerRef.current?.resetCursorState();
  };

  /** False once something new was written, which a failed send must not overwrite. */
  const isComposerEmpty = () => {
    const draft = useComposerDraftStore.getState().getComposerDraft(composerDraftTarget);
    return (
      promptRef.current.length === 0 &&
      composerImagesRef.current.length === 0 &&
      composerElementContextsRef.current.length === 0 &&
      (draft?.previewAnnotations.length ?? 0) === 0 &&
      (draft?.reviewComments.length ?? 0) === 0
    );
  };

  const restoreComposer = (snapshot: ComposerSnapshot) => {
    const { prompt, elementContexts } = snapshot;
    const images = snapshot.images.map(cloneComposerImageForRetry);
    promptRef.current = prompt;
    composerImagesRef.current = images;
    composerElementContextsRef.current = elementContexts;
    drafts.setComposerDraftPrompt(composerDraftTarget, prompt);
    drafts.addComposerDraftImages(composerDraftTarget, images);
    drafts.setComposerDraftElementContexts(composerDraftTarget, elementContexts);
    drafts.setComposerDraftPreviewAnnotations(composerDraftTarget, snapshot.previewAnnotations);
    drafts.setComposerDraftReviewComments(composerDraftTarget, snapshot.reviewComments);
    const terminalThreadKey = terminalContextKey(composerDraftTarget);
    if (terminalThreadKey) {
      useTerminalContextStore.getState().restore(terminalThreadKey, snapshot.terminalContexts);
    }
    composerRef.current?.resetCursorState({
      cursor: collapseExpandedComposerCursor(prompt, prompt.length),
      prompt,
      detectTrigger: true,
    });
  };

  return { clearComposer, isComposerEmpty, restoreComposer };
}

export type ComposerContent = ReturnType<typeof useComposerContent>;
