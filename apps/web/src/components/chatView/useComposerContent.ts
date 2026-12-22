import { collapseExpandedComposerCursor } from "../../composer-logic";
import { useComposerDraftStore } from "../../composerDraftStore";
import {
  pendingTerminalContexts,
  terminalContextKey,
  useTerminalContextStore,
} from "../../terminal/terminalContext";
import { cloneComposerImageForRetry } from "../ChatView.logic";
import type { ComposerSnapshot } from "./outgoingMessage";
import { joinSnapshots } from "./sentMessages";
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

  const writeDraft = (snapshot: ComposerSnapshot, images = snapshot.images.map(cloneComposerImageForRetry)) => {
    drafts.setComposerDraftPrompt(composerDraftTarget, snapshot.prompt);
    drafts.addComposerDraftImages(composerDraftTarget, images);
    drafts.setComposerDraftElementContexts(composerDraftTarget, snapshot.elementContexts);
    drafts.setComposerDraftPreviewAnnotations(composerDraftTarget, snapshot.previewAnnotations);
    drafts.setComposerDraftReviewComments(composerDraftTarget, snapshot.reviewComments);
    const terminalThreadKey = terminalContextKey(composerDraftTarget);
    if (terminalThreadKey) {
      useTerminalContextStore.getState().restore(terminalThreadKey, snapshot.terminalContexts);
    }
  };

  const restoreComposer = (snapshot: ComposerSnapshot) => {
    const { prompt, elementContexts } = snapshot;
    const images = snapshot.images.map(cloneComposerImageForRetry);
    composerImagesRef.current = images;
    composerElementContextsRef.current = elementContexts;
    writeDraft(snapshot, images);
    promptRef.current = prompt;
    composerRef.current?.resetCursorState({
      cursor: collapseExpandedComposerCursor(prompt, prompt.length),
      prompt,
      detectTrigger: true,
    });
  };

  /** The same for a thread that is no longer the open one: only its saved draft changes. */
  const putBackInDraft = (snapshots: readonly ComposerSnapshot[]) => {
    const draft = useComposerDraftStore.getState().getComposerDraft(composerDraftTarget);
    if (!draft) {
      writeDraft(joinSnapshots(snapshots));
      return;
    }
    const terminalContexts = pendingTerminalContexts(terminalContextKey(composerDraftTarget));
    writeDraft(joinSnapshots([...snapshots, { ...draft, terminalContexts }]));
  };

  /** Puts messages back in front of whatever is being written now, so neither is lost. */
  const putBackInComposer = (snapshots: readonly ComposerSnapshot[]) => {
    const current = composerRef.current?.getSendContext();
    const terminalThreadKey = terminalContextKey(composerDraftTarget);
    restoreComposer(
      joinSnapshots(
        current
          ? [
              ...snapshots,
              { ...current, terminalContexts: pendingTerminalContexts(terminalThreadKey) },
            ]
          : snapshots,
      ),
    );
  };

  return { clearComposer, isComposerEmpty, restoreComposer, putBackInComposer, putBackInDraft };
}

export type ComposerContent = ReturnType<typeof useComposerContent>;
