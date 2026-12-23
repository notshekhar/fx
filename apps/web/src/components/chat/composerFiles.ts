/**
 * How files reach the composer besides paste: dropped anywhere in the
 * window, or picked in the system's file dialog (`/attach`).
 */
import { useEffect, useEffectEvent } from "react";

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** An effect the drag's source allows: with any other the system refuses the drop, and nothing says so. */
export function acceptedEffect(allowed: DataTransfer["effectAllowed"]): "copy" | "move" | "link" {
  if (allowed === "move" || allowed === "linkMove") return "move";
  return allowed === "link" ? "link" : "copy";
}

/**
 * Files dropped anywhere in the window — the input included — as in Delta.
 * Taken in the capture phase: the editor (Lexical) handles a drop on itself
 * by preventing it and dropping the files, so a listener that waits for the
 * bubble never got a drop aimed at the input. Without a handler at all the
 * window would open the file in place of the app. Drags of mentions from the
 * file tree are not "Files" and stay with the input's own handlers.
 */
export function useWindowFileDrop(onFiles: (files: File[]) => void): void {
  const take = useEffectEvent(onFiles);
  useEffect(() => {
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = acceptedEffect(event.dataTransfer.effectAllowed);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      take(Array.from(event.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragover", onDragOver, true);
    window.addEventListener("drop", onDrop, true);
    return () => {
      window.removeEventListener("dragover", onDragOver, true);
      window.removeEventListener("drop", onDrop, true);
    };
  }, []);
}

/**
 * Opens the system's file dialog (Finder on macOS) and resolves with what
 * was picked; empty when it was cancelled. A file input, so each pick is a
 * `File` with its path, exactly like a dropped one.
 */
export function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.addEventListener("change", () => resolve(Array.from(input.files ?? [])), { once: true });
    input.addEventListener("cancel", () => resolve([]), { once: true });
    input.click();
  });
}
