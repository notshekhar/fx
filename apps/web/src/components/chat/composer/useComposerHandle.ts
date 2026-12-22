import { useImperativeHandle } from "react";
import {
  clampCollapsedComposerCursor,
  detectComposerTrigger,
  expandCollapsedComposerCursor,
} from "../../../composer-logic";
import type { ChatComposerHandle, ChatComposerProps } from "./types";
import type { ComposerDraft } from "./useComposerDraft";
import type { ComposerInputState } from "./useComposerInputState";
import type { ComposerModel } from "./useComposerModel";
import type { ComposerPromptEditing } from "./useComposerPromptEditing";
import type { ComposerStatus } from "./useComposerStatus";

/** Fills `composerRef`, the parent's way to drive the composer and read a send from it. */
export function useComposerHandle({
  props,
  draft,
  model,
  status,
  input,
  editing,
  isComposerModelPickerOpen,
  setIsComposerModelPickerOpen,
}: {
  props: ChatComposerProps;
  draft: ComposerDraft;
  model: ComposerModel;
  status: ComposerStatus;
  input: ComposerInputState;
  editing: ComposerPromptEditing;
  isComposerModelPickerOpen: boolean;
  setIsComposerModelPickerOpen: (next: boolean | ((open: boolean) => boolean)) => void;
}): void {
  const { composerElementContextsRef, composerImagesRef, composerRef, promptRef } = props;
  const { isConnecting, pendingUserInputs, projectSelectionRequired } = props;
  const { composerPreviewAnnotations, composerReviewComments } = draft;
  const { isComposerApprovalState } = status;
  const {
    composerEditorRef,
    setComposerCursor,
    setComposerHighlightedItemId,
    setComposerTrigger,
  } = input;
  const { applyPromptReplacement, insertComposerTextAtEnd, readComposerSnapshot } = editing;
  const {
    noProviderAvailable,
    selectedModel,
    selectedModelOptionsForDispatch,
    selectedModelSelection,
    selectedPromptEffort,
    selectedProvider,
    selectedProviderModels,
  } = model;

  useImperativeHandle(
    composerRef,
    (): ChatComposerHandle => ({
      focusAtEnd: () => {
        composerEditorRef.current?.focusAtEnd();
      },
      focusAt: (cursor: number) => {
        composerEditorRef.current?.focusAt(cursor);
      },
      insertTextAtEnd: insertComposerTextAtEnd,
      openModelPicker: () => {
        setIsComposerModelPickerOpen(true);
      },
      toggleModelPicker: () => {
        setIsComposerModelPickerOpen((open) => !open);
      },
      isModelPickerOpen: () => isComposerModelPickerOpen,
      readSnapshot: () => {
        return readComposerSnapshot();
      },
      resetCursorState: (options?: {
        cursor?: number;
        prompt?: string;
        detectTrigger?: boolean;
      }) => {
        const promptForState = options?.prompt ?? promptRef.current;
        const cursor = clampCollapsedComposerCursor(promptForState, options?.cursor ?? 0);
        setComposerHighlightedItemId(null);
        setComposerCursor(cursor);
        setComposerTrigger(
          options?.detectTrigger
            ? detectComposerTrigger(
                promptForState,
                expandCollapsedComposerCursor(promptForState, cursor),
              )
            : null,
        );
      },
      getSendContext: () => ({
        prompt: promptRef.current,
        images: composerImagesRef.current,
        elementContexts: composerElementContextsRef.current,
        previewAnnotations: composerPreviewAnnotations,
        reviewComments: composerReviewComments,
        selectedPromptEffort,
        selectedModelOptionsForDispatch,
        selectedModelSelection,
        providerAvailable: !noProviderAvailable,
        selectedProvider,
        selectedModel,
        selectedProviderModels,
      }),
    }),
    [
      promptRef,
      composerImagesRef,
      composerElementContextsRef,
      composerPreviewAnnotations,
      composerReviewComments,
      isConnecting,
      isComposerApprovalState,
      pendingUserInputs.length,
      projectSelectionRequired,
      applyPromptReplacement,
      isComposerModelPickerOpen,
      readComposerSnapshot,
      selectedModel,
      selectedModelOptionsForDispatch,
      selectedModelSelection,
      noProviderAvailable,
      selectedPromptEffort,
      selectedProvider,
      selectedProviderModels,
      composerEditorRef,
      setComposerCursor,
      setComposerHighlightedItemId,
      setComposerTrigger,
      setIsComposerModelPickerOpen,
    ],
  );
}
