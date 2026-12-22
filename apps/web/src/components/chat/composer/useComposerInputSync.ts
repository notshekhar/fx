/** Keeps the input in step with what changes around it: the draft, a question, the thread. */
import { useEffect, useRef } from "react";
import {
  clampCollapsedComposerCursor,
  collapseExpandedComposerCursor,
  detectComposerTrigger,
  expandCollapsedComposerCursor,
} from "../../../composer-logic";
import type { ChatComposerProps } from "./types";
import type { ComposerDraft } from "./useComposerDraft";
import type { ComposerInputState } from "./useComposerInputState";
import type { ComposerDragState } from "./useComposerMentionDrop";
import type { ComposerStatus } from "./useComposerStatus";

/** The parent sends from these refs, so they follow the draft. */
export function useSyncDraftRefs(
  props: Pick<ChatComposerProps, "composerElementContextsRef" | "composerImagesRef" | "promptRef">,
  draft: ComposerDraft,
  input: ComposerInputState,
): void {
  const { composerElementContextsRef, composerImagesRef, promptRef } = props;
  const { composerElementContexts, composerImages, prompt } = draft;
  const { setComposerCursor } = input;

  useEffect(() => {
    // What was just typed came with its own cursor; only a draft changed from
    // elsewhere can leave the cursor past its end.
    if (promptRef.current === prompt) return;
    promptRef.current = prompt;
    setComposerCursor((existing) => clampCollapsedComposerCursor(prompt, existing));
  }, [prompt, promptRef, setComposerCursor]);

  useEffect(() => {
    composerImagesRef.current = composerImages;
  }, [composerImages, composerImagesRef]);

  useEffect(() => {
    composerElementContextsRef.current = composerElementContexts;
  }, [composerElementContexts, composerElementContextsRef]);
}

/** While the agent asks a question, the input holds the answer being written to it. */
export function usePendingAnswerSync(
  props: Pick<ChatComposerProps, "activePendingProgress" | "promptRef">,
  { activePendingUserInput }: ComposerStatus,
  input: ComposerInputState,
): void {
  const { activePendingProgress, promptRef } = props;
  const { setComposerCursor, setComposerHighlightedItemId, setComposerTrigger } = input;

  const lastSyncedPendingInputRef = useRef<{
    requestId: string | null;
    questionId: string | null;
  } | null>(null);

  useEffect(() => {
    const nextCustomAnswer = activePendingProgress?.customAnswer;
    if (typeof nextCustomAnswer !== "string") {
      lastSyncedPendingInputRef.current = null;
      return;
    }

    const nextRequestId = activePendingUserInput?.requestId ?? null;
    const nextQuestionId = activePendingProgress?.activeQuestion?.id ?? null;
    const questionChanged =
      lastSyncedPendingInputRef.current?.requestId !== nextRequestId ||
      lastSyncedPendingInputRef.current?.questionId !== nextQuestionId;
    const textChangedExternally = promptRef.current !== nextCustomAnswer;

    lastSyncedPendingInputRef.current = {
      requestId: nextRequestId,
      questionId: nextQuestionId,
    };

    if (!questionChanged && !textChangedExternally) {
      return;
    }

    promptRef.current = nextCustomAnswer;
    const nextCursor = collapseExpandedComposerCursor(nextCustomAnswer, nextCustomAnswer.length);
    setComposerCursor(nextCursor);
    setComposerTrigger(
      detectComposerTrigger(
        nextCustomAnswer,
        expandCollapsedComposerCursor(nextCustomAnswer, nextCursor),
      ),
    );
    setComposerHighlightedItemId(null);
  }, [
    activePendingProgress?.customAnswer,
    activePendingProgress?.activeQuestion?.id,
    activePendingUserInput?.requestId,
    promptRef,
    setComposerCursor,
    setComposerHighlightedItemId,
    setComposerTrigger,
  ]);
}

/** Another thread or draft starts with the caret at the end and nothing half-dragged. */
export function useResetOnThreadChange(
  props: Pick<ChatComposerProps, "activeThreadId" | "draftId" | "promptRef">,
  input: ComposerInputState,
  drag: ComposerDragState,
): void {
  const { activeThreadId, draftId, promptRef } = props;
  const { setComposerCursor, setComposerHighlightedItemId, setComposerTrigger } = input;
  const { dragDepthRef, setIsDragOverComposer } = drag;

  useEffect(() => {
    setComposerHighlightedItemId(null);
    setComposerCursor(collapseExpandedComposerCursor(promptRef.current, promptRef.current.length));
    setComposerTrigger(detectComposerTrigger(promptRef.current, promptRef.current.length));
    dragDepthRef.current = 0;
    setIsDragOverComposer(false);
  }, [
    draftId,
    activeThreadId,
    promptRef,
    dragDepthRef,
    setComposerCursor,
    setComposerHighlightedItemId,
    setComposerTrigger,
    setIsDragOverComposer,
  ]);
}
