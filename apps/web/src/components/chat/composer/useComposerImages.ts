import { type RefObject, useCallback, useEffect, useRef } from "react";
import type { ThreadId } from "@loop/contracts";
import { inlineImageToken } from "@loop/shared/composerInlineTokens";
import { toastManager } from "../../ui/toast";
import { acceptAttachments, prepareAttachments } from "./prepareAttachments";
import { expandDraftImage } from "./expandDraftImage";
import type { ChatComposerProps } from "./types";
import type { ComposerDraft } from "./useComposerDraft";
import type { ComposerModel } from "./useComposerModel";
import type { ComposerPromptEditing } from "./useComposerPromptEditing";

/** The images on the message: taking new ones in, and the chips that stand for them. */
export function useComposerImages({
  props,
  draft,
  model,
  editing,
  pendingImageCompressionsRef,
}: {
  props: ChatComposerProps;
  draft: ComposerDraft;
  model: ComposerModel;
  editing: ComposerPromptEditing;
  pendingImageCompressionsRef: RefObject<Map<ThreadId, number>>;
}) {
  const { activePendingProgress, activeThreadId, composerImagesRef } = props;
  const { onExpandImage, pendingUserInputs, promptRef, setThreadError } = props;
  const { addComposerImage, addComposerImagesToDraft, inlinedImageIds, removeComposerImage } =
    draft;
  const { attachmentSupport, selectedModel } = model;
  const { applyPromptReplacement, readComposerSnapshot } = editing;
  /** Images this composer placed inline, so a chip deleted from the prompt drops its image. */
  const inlineImageIdsRef = useRef<Set<string>>(new Set());

  const addComposerImages = async (files: File[]) => {
    if (!activeThreadId || files.length === 0) return;
    // Images go where the cursor is, inline in the prompt, as in Delta. Read
    // now: compressing takes a moment, and the paste happened here.
    const insertAt = readComposerSnapshot().expandedCursor;
    if (pendingUserInputs.length > 0) {
      toastManager.add({
        type: "error",
        title: "Attach files after answering plan questions.",
      });
      return;
    }
    // Captured before the awaits below: the user may switch threads while a
    // large image is being compressed, and the attachments and errors belong
    // to the thread the paste happened in.
    const threadId = activeThreadId;

    // Validation happens synchronously so concurrent pastes see each other:
    // accepted files reserve their attachment slots (via the pending counter)
    // before the first await, keeping the total under the limit.
    const pendingCount = pendingImageCompressionsRef.current.get(threadId) ?? 0;
    const { acceptedFiles, error } = acceptAttachments(files, {
      support: attachmentSupport,
      selectedModel,
      reservedCount: composerImagesRef.current.length + pendingCount,
    });
    setThreadError(threadId, error);
    if (acceptedFiles.length === 0) return;

    pendingImageCompressionsRef.current.set(threadId, pendingCount + acceptedFiles.length);
    try {
      const { attachments, error: compressionError } = await prepareAttachments(acceptedFiles);
      if (attachments.length === 1 && attachments[0]) {
        addComposerImage(attachments[0]);
      } else if (attachments.length > 1) {
        addComposerImagesToDraft(attachments);
      }
      const inline = attachments.filter((image) => image.type === "image");
      if (inline.length > 0 && threadId === activeThreadId && !activePendingProgress) {
        for (const image of inline) inlineImageIdsRef.current.add(image.id);
        const at = Math.min(insertAt, promptRef.current.length);
        applyPromptReplacement(at, at, inline.map((image) => inlineImageToken(image.id)).join(""));
      }
      // Only failures are reported here. Success must not pass `null`: by
      // now other work (a failed send, an overlapping paste) may have set a
      // thread error this call knows nothing about, and clearing it would
      // swallow that message.
      if (compressionError !== null) {
        setThreadError(threadId, compressionError);
      }
    } finally {
      const remaining =
        (pendingImageCompressionsRef.current.get(threadId) ?? 0) - acceptedFiles.length;
      if (remaining > 0) {
        pendingImageCompressionsRef.current.set(threadId, remaining);
      } else {
        pendingImageCompressionsRef.current.delete(threadId);
      }
    }
  };

  // An inline image lives in the prompt: deleting its chip removes it.
  useEffect(() => {
    if (inlineImageIdsRef.current.size === 0) return;
    const placed = new Set(inlinedImageIds);
    for (const id of inlineImageIdsRef.current) {
      if (placed.has(id)) continue;
      inlineImageIdsRef.current.delete(id);
      if (composerImagesRef.current.some((image) => image.id === id)) removeComposerImage(id);
    }
  }, [inlinedImageIds, composerImagesRef, removeComposerImage]);

  const openComposerImage = useCallback(
    (imageId: string) => expandDraftImage(composerImagesRef.current, imageId, onExpandImage),
    [composerImagesRef, onExpandImage],
  );

  return { addComposerImages, openComposerImage };
}

export type ComposerImages = ReturnType<typeof useComposerImages>;
