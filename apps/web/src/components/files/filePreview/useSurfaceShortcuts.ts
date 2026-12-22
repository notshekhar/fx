import type { SelectedLineRange } from "@pierre/diffs";
import { Editor } from "@pierre/diffs/editor";
import { useEffect, type RefObject } from "react";
import type { FileCommentAnnotationGroup } from "../fileCommentAnnotations";
import { installFileEditorDismissal } from "../fileEditorDismissal";
import { installFileSaveShortcut } from "../fileSaveShortcut";
import { isFileEditorFocused } from "../../../lib/fileEditorFocus";
import { FileSaveCoordinator } from "../fileSaveCoordinator";

/** Escape and a click outside drop the selection, and `mod+s` saves the file. */
export function useSurfaceShortcuts({
  surfaceRef,
  surfaceReady,
  editor,
  hasOpenCommentForm,
  setSelectedRange,
  saveCoordinator,
}: {
  surfaceRef: RefObject<HTMLDivElement | null>;
  /** False until the surface is mounted. */
  surfaceReady: boolean;
  editor: Editor<FileCommentAnnotationGroup>;
  hasOpenCommentForm: boolean;
  setSelectedRange: (range: SelectedLineRange | null) => void;
  saveCoordinator: FileSaveCoordinator;
}) {
  useEffect(() => {
    const root = surfaceRef.current;
    if (!root) return;
    return installFileEditorDismissal({
      root,
      editor,
      isBlocked: () => hasOpenCommentForm,
      onDismiss: () => setSelectedRange(null),
    });
  }, [surfaceRef, editor, hasOpenCommentForm, setSelectedRange, surfaceReady]);
  /**
   * The save. Scoped to this pane's root so it only fires for the file the
   * keystroke was aimed at, and so `mod+s` still stashes the composer draft
   * everywhere else.
   */
  useEffect(() => {
    const root = surfaceRef.current;
    if (!root) return;
    return installFileSaveShortcut({
      root,
      isEnabled: isFileEditorFocused,
      onSave: () => void saveCoordinator.save(),
    });
  }, [surfaceRef, saveCoordinator, surfaceReady]);
}
