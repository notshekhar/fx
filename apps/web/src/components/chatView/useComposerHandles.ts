import { useRef, useCallback, useEffect } from "react";
import type { ComposerImageAttachment } from "../../composerDraftStore";
import type { ElementContextDraft } from "../../lib/elementContext";
import type { ChatComposerHandle } from "../chat/ChatComposer";
import { useComposerHandleContext } from "../../composerHandleContext";
import type { ActiveThreadState } from "./useActiveThread";

/** The composer's imperative handle, the refs its unsent content lives in, and ways to focus it. */
export function useComposerHandles() {
  const promptRef = useRef("");
  const composerImagesRef = useRef<ComposerImageAttachment[]>([]);
  const composerElementContextsRef = useRef<ElementContextDraft[]>([]);
  const localComposerRef = useRef<ChatComposerHandle | null>(null);
  const composerRef = useComposerHandleContext() ?? localComposerRef;

  const focusComposer = useCallback(() => {
    composerRef.current?.focusAtEnd();
  }, [composerRef]);
  const insertIntoComposer = useCallback(
    (text: string) => {
      composerRef.current?.insertTextAtEnd(text);
    },
    [composerRef],
  );
  const scheduleComposerFocus = useCallback(() => {
    window.requestAnimationFrame(() => {
      focusComposer();
    });
  }, [focusComposer]);

  return {
    promptRef,
    composerImagesRef,
    composerElementContextsRef,
    composerRef,
    focusComposer,
    insertIntoComposer,
    scheduleComposerFocus,
  };
}

export type ComposerHandles = ReturnType<typeof useComposerHandles>;

/** Puts the cursor in the composer whenever another thread opens. */
export function useFocusComposerOnThreadChange({
  composer,
  thread,
}: {
  composer: ComposerHandles;
  thread: ActiveThreadState;
}) {
  const { focusComposer } = composer;
  const { activeThread } = thread;

  useEffect(() => {
    if (!activeThread?.id) return;
    const frame = window.requestAnimationFrame(() => {
      focusComposer();
    });
    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [activeThread?.id, focusComposer]);
}
