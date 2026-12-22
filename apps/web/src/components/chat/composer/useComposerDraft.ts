import { useCallback, useMemo } from "react";
import { inlineImageIds } from "@loop/shared/composerInlineTokens";
import { terminalContextKey, useTerminalContexts } from "~/terminal/terminalContext";
import {
  type ComposerImageAttachment,
  useComposerDraftStore,
  useComposerThreadDraft,
} from "../../../composerDraftStore";
import type { ChatComposerProps } from "./types";

/** This thread's draft: the prompt, what is attached to it, and how to change each. */
export function useComposerDraft(composerDraftTarget: ChatComposerProps["composerDraftTarget"]) {
  const composerDraft = useComposerThreadDraft(composerDraftTarget);
  const prompt = composerDraft.prompt;
  // Images placed in the prompt draw as chips there, not in the strip above it.
  const inlinedImageIds = useMemo(() => inlineImageIds(prompt), [prompt]);
  const inlinedImageIdSet = useMemo(() => new Set(inlinedImageIds), [inlinedImageIds]);
  const nonPersistedComposerImageIds = composerDraft.nonPersistedImageIds;
  const nonPersistedComposerImageIdSet = useMemo(
    () => new Set(nonPersistedComposerImageIds),
    [nonPersistedComposerImageIds],
  );
  const composerTerminalContextKey = terminalContextKey(composerDraftTarget);
  const composerTerminalContextCount = useTerminalContexts(composerTerminalContextKey).length;

  return {
    activeProvider: composerDraft.activeProvider,
    prompt,
    composerImages: composerDraft.images,
    inlinedImageIds,
    inlinedImageIdSet,
    nonPersistedComposerImageIdSet,
    composerElementContexts: composerDraft.elementContexts,
    composerPreviewAnnotations: composerDraft.previewAnnotations,
    composerReviewComments: composerDraft.reviewComments,
    composerTerminalContextKey,
    composerTerminalContextCount,
    ...useComposerDraftActions(composerDraftTarget),
  };
}

export type ComposerDraft = ReturnType<typeof useComposerDraft>;

/** The draft store's actions, already pointed at this draft. */
function useComposerDraftActions(composerDraftTarget: ChatComposerProps["composerDraftTarget"]) {
  const setComposerDraftPrompt = useComposerDraftStore((store) => store.setPrompt);
  const addComposerDraftImage = useComposerDraftStore((store) => store.addImage);
  const addComposerDraftImages = useComposerDraftStore((store) => store.addImages);
  const removeComposerDraftImage = useComposerDraftStore((store) => store.removeImage);
  const removeComposerDraftElementContext = useComposerDraftStore(
    (store) => store.removeElementContext,
  );
  const removeComposerDraftPreviewAnnotation = useComposerDraftStore(
    (store) => store.removePreviewAnnotation,
  );
  const removeComposerDraftReviewComment = useComposerDraftStore(
    (store) => store.removeReviewComment,
  );
  const clearComposerDraftPromptAndImages = useComposerDraftStore(
    (store) => store.clearComposerPromptAndImages,
  );

  const setPrompt = useCallback(
    (nextPrompt: string) => setComposerDraftPrompt(composerDraftTarget, nextPrompt),
    [composerDraftTarget, setComposerDraftPrompt],
  );
  const addComposerImage = useCallback(
    (image: ComposerImageAttachment) => addComposerDraftImage(composerDraftTarget, image),
    [composerDraftTarget, addComposerDraftImage],
  );
  const addComposerImagesToDraft = useCallback(
    (images: ComposerImageAttachment[]) => addComposerDraftImages(composerDraftTarget, images),
    [composerDraftTarget, addComposerDraftImages],
  );
  const removeComposerImage = useCallback(
    (imageId: string) => removeComposerDraftImage(composerDraftTarget, imageId),
    [composerDraftTarget, removeComposerDraftImage],
  );
  const clearPromptAndImages = useCallback(
    () => clearComposerDraftPromptAndImages(composerDraftTarget),
    [clearComposerDraftPromptAndImages, composerDraftTarget],
  );

  return {
    setPrompt,
    addComposerImage,
    addComposerImagesToDraft,
    removeComposerImage,
    clearPromptAndImages,
    removeElementContext: (contextId: string) =>
      removeComposerDraftElementContext(composerDraftTarget, contextId),
    removePreviewAnnotation: (annotationId: string) =>
      removeComposerDraftPreviewAnnotation(composerDraftTarget, annotationId),
    removeReviewComment: (commentId: string) =>
      removeComposerDraftReviewComment(composerDraftTarget, commentId),
  };
}
