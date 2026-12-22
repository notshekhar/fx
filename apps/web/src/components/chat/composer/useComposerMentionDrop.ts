import { type DragEvent, useEffect, useRef, useState } from "react";
import { toastManager } from "../../ui/toast";
import { dataTransferHasComposerMention, makeComposerMentionDragHandlers } from "../composerMentionDrag";
import type { ComposerPromptEditing } from "./useComposerPromptEditing";

/** Whether a drag is over the composer. */
export function useComposerDragState() {
  const [isDragOverComposer, setIsDragOverComposer] = useState(false);
  const dragDepthRef = useRef(0);
  return { isDragOverComposer, setIsDragOverComposer, dragDepthRef };
}

export type ComposerDragState = ReturnType<typeof useComposerDragState>;

/** A row dragged out of the file tree and dropped here is mentioned in the prompt. */
export function useComposerMentionDrop(
  { isDragOverComposer, setIsDragOverComposer, dragDepthRef }: ComposerDragState,
  { insertComposerTextAtEnd }: ComposerPromptEditing,
) {
  // File-tree drags land as mentions. Handled in the capture phase so the
  // editor never sees the drop; the load-bearing rules (native stop, "move"
  // effect, no eager focus) live in makeComposerMentionDragHandlers.
  const composerMentionDragHandlers = makeComposerMentionDragHandlers({
    insertMentionAtEnd: (text) => insertComposerTextAtEnd(text, { ensureLeadingBoundary: true }),
    setDragActive: setIsDragOverComposer,
    onInsertRejected: () => {
      toastManager.add({
        type: "error",
        title: "Unable to add to chat",
        description: "The composer is busy; try again once it is ready.",
      });
    },
  });

  const onComposerMentionDragLeaveCapture = (event: DragEvent<HTMLDivElement>) => {
    if (!dataTransferHasComposerMention(event.dataTransfer.types)) return;
    event.stopPropagation();
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
    setIsDragOverComposer(false);
  };

  // A cancelled drag (Escape) can end without a dragleave on the hovered
  // target, which would leave the drop highlight stuck. dragend always fires
  // on the in-page drag source and bubbles to window, so it is the reset of
  // last resort while the highlight is up.
  useEffect(() => {
    if (!isDragOverComposer) return;
    const onWindowDragEnd = () => {
      dragDepthRef.current = 0;
      setIsDragOverComposer(false);
    };
    window.addEventListener("dragend", onWindowDragEnd);
    return () => window.removeEventListener("dragend", onWindowDragEnd);
  }, [dragDepthRef, isDragOverComposer, setIsDragOverComposer]);

  return { ...composerMentionDragHandlers, onDragLeave: onComposerMentionDragLeaveCapture };
}

export type ComposerMentionDrop = ReturnType<typeof useComposerMentionDrop>;
