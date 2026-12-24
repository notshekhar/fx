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

/** On <html> while files are over the window; index.css makes it the only drop target. */
const FILE_DRAG_ATTRIBUTE = "data-file-drag";

/**
 * Files dropped anywhere in the window — the input included — as in Delta.
 * Taken in the capture phase: the editor (Lexical) handles a drop on itself
 * by preventing it and dropping the files, so a listener that waits for the
 * bubble never got a drop aimed at the input. Without a handler at all the
 * window would open the file in place of the app. Drags of mentions from the
 * file tree are not "Files" and stay with the input's own handlers.
 *
 * The page is made transparent to the pointer while files are over it, so
 * <html> is under them throughout. A streaming reply replaces the elements
 * under a still pointer, and Chromium refuses a drop on an element it has just
 * found, or sends it to one that is already gone.
 */
export function listenForWindowFileDrops(onFiles: (files: File[]) => void): () => void {
  const root = document.documentElement;
  const release = () => root.removeAttribute(FILE_DRAG_ATTRIBUTE);
  const accept = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    root.setAttribute(FILE_DRAG_ATTRIBUTE, "");
    if (event.dataTransfer) event.dataTransfer.dropEffect = acceptedEffect(event.dataTransfer.effectAllowed);
  };
  const onDragLeave = (event: DragEvent) => {
    if (event.relatedTarget === null) release();
  };
  const onDrop = (event: DragEvent) => {
    release();
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    onFiles(Array.from(event.dataTransfer?.files ?? []));
  };
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  window.addEventListener("dragenter", accept, options);
  window.addEventListener("dragover", accept, options);
  window.addEventListener("dragleave", onDragLeave, options);
  window.addEventListener("drop", onDrop, options);
  // The pointer only moves again once a drag is over, however it ended.
  window.addEventListener("pointermove", release, options);
  return () => {
    controller.abort();
    release();
  };
}

export function useWindowFileDrop(onFiles: (files: File[]) => void): void {
  const take = useEffectEvent(onFiles);
  useEffect(() => listenForWindowFileDrops((files) => take(files)), []);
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
