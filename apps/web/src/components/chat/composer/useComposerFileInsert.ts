import { type ClipboardEvent, type RefObject, useEffect } from "react";
import { baseName, clipboardFilePaths, pathForFile, pathsAsText } from "~/lib/filePaths";
import { useMachine } from "~/loop/machines";
import {
  classifyAttachment,
  isAttachableFileKind,
  type ModelAttachmentSupport,
} from "../../../loop/modelAttachments";
import { pickFiles, useWindowFileDrop } from "../composerFiles";
import type { ChatComposerProps } from "./types";
import type { ComposerImages } from "./useComposerImages";
import type { ComposerPromptEditing } from "./useComposerPromptEditing";

/** Pasted, dropped and picked files. Returns the editor's paste handler. */
export function useComposerFileInsert({
  props,
  attachmentSupport,
  editing,
  images: { addComposerImages },
  attachFromPickerRef,
}: {
  props: ChatComposerProps;
  attachmentSupport: ModelAttachmentSupport;
  editing: ComposerPromptEditing;
  images: ComposerImages;
  attachFromPickerRef: RefObject<() => void>;
}) {
  const { activeThreadId, environmentId, focusComposer, promptRef, setThreadError } = props;
  const { applyPromptReplacement, readComposerSnapshot } = editing;
  const machine = useMachine(environmentId);

  const insertPaths = (paths: readonly string[]) => {
    const at = Math.min(readComposerSnapshot().expandedCursor, promptRef.current.length);
    const before = promptRef.current.slice(0, at);
    const after = promptRef.current.slice(at);
    const text = `${before.length > 0 && !/\s$/.test(before) ? " " : ""}${pathsAsText(paths)}${/^\s/.test(after) ? "" : " "}`;
    applyPromptReplacement(at, at, text);
  };

  /**
   * Files into the message, Delta's way: an image the model can read becomes
   * an image, inline at the cursor; anything else becomes its path, typed in
   * at the cursor, for the agent to read from disk. `copiedPaths` are the
   * files copied in Finder / Explorer — for those the clipboard's `File`s are
   * often just icons, so an image is only taken when its real file came too.
   */
  const insertFiles = async (files: File[], copiedPaths: readonly string[]) => {
    const { images, paths, unreachable } = sortFiles(files, copiedPaths, attachmentSupport);
    if (activeThreadId) {
      for (const file of unreachable) {
        setThreadError(activeThreadId, `'${file.name || "This file"}' is not on disk, so its path can't be added.`);
      }
    }
    if (paths.length > 0 && machine) {
      // The agent runs there, where a path from this disk names nothing.
      setThreadError(activeThreadId, `Only images can be added here: other files are on this machine, and the agent runs on ${machine.name}.`);
    } else if (paths.length > 0) {
      insertPaths(paths);
    }
    if (images.length > 0) await addComposerImages(images);
  };

  const onComposerPaste = (event: ClipboardEvent<HTMLElement>) => {
    const data = event.clipboardData;
    const files = Array.from(data.files);
    if (files.length === 0 && !data.types.includes("Files")) return;
    // Rich text copied from an app (a document, a sheet) carries a rendered
    // picture of itself next to the text: the text is what was meant.
    const text = data.getData("text/plain");
    if (text.trim() !== "" && data.types.includes("text/html")) return;
    event.preventDefault();
    void clipboardFilePaths().then((copiedPaths) => insertFiles(files, copiedPaths));
  };

  // Dropped or picked files go in at the input's cursor, as pasted ones do.
  const insertFilesAtCursor = (files: File[]) => {
    if (files.length === 0) return;
    focusComposer();
    requestAnimationFrame(() => void insertFiles(files, []));
  };
  useWindowFileDrop(insertFilesAtCursor);
  useEffect(() => {
    attachFromPickerRef.current = () => void pickFiles().then(insertFilesAtCursor);
  });

  return onComposerPaste;
}

/** Which files go in as images, which as their paths, and which have neither to give. */
function sortFiles(
  files: ReadonlyArray<File>,
  copiedPaths: readonly string[],
  attachmentSupport: ModelAttachmentSupport,
): { images: File[]; paths: string[]; unreachable: File[] } {
  const images: File[] = [];
  const paths: string[] = [];
  const unreachable: File[] = [];
  const isImage = (file: File) =>
    attachmentSupport.image && classifyAttachment(file.type, attachmentSupport).ok;
  if (copiedPaths.length > 0) {
    for (const path of copiedPaths) {
      const file = files.find((candidate) => candidate.name === baseName(path));
      if (file && isImage(file)) images.push(file);
      else paths.push(path);
    }
  } else {
    for (const file of files) {
      if (isImage(file)) {
        images.push(file);
        continue;
      }
      const path = pathForFile(file);
      if (path) paths.push(path);
      else if (isAttachableFileKind(file.type)) images.push(file);
      else unreachable.push(file);
    }
  }
  return { images, paths, unreachable };
}
