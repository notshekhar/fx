import type { SelectedLineRange } from "@pierre/diffs";
import { useCallback, useRef, useState } from "react";
import type { FilePostRender } from "./types";

interface FileSelectionOverride {
  revealRequestId: number;
  range: SelectedLineRange | null;
}

/** The selected lines; a new reveal drops the selection made before it. */
export function useFileSelection(revealRequestId: number) {
  const [selectionOverride, setSelectionOverride] = useState<FileSelectionOverride | null>(null);
  const selectedRange =
    selectionOverride?.revealRequestId === revealRequestId ? selectionOverride.range : null;
  const setSelectedRange = useCallback(
    (range: SelectedLineRange | null) => {
      setSelectionOverride({ revealRequestId, range });
    },
    [revealRequestId],
  );
  return { selectedRange, setSelectedRange };
}

/** Puts the selection back after the file is drawn again. */
export function useSelectionPostRender(
  onPostRender: FilePostRender,
  selectedRange: SelectedLineRange | null,
): FilePostRender {
  const selectionFrameRef = useRef<number | null>(null);
  return useCallback<FilePostRender>(
    (fileContainer, instance, phase) => {
      onPostRender(fileContainer, instance, phase);

      if (selectionFrameRef.current !== null) {
        cancelAnimationFrame(selectionFrameRef.current);
        selectionFrameRef.current = null;
      }
      if (phase === "unmount") return;

      selectionFrameRef.current = requestAnimationFrame(() => {
        selectionFrameRef.current = null;
        if (!fileContainer.isConnected) return;
        instance.setSelectedLines(selectedRange, { notify: false });
      });
    },
    [onPostRender, selectedRange],
  );
}
