import type { ScopedThreadRef } from "@loop/contracts";
import type { SelectedLineRange } from "@pierre/diffs";
import { useCallback, useState } from "react";
import { type DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { buildFileReviewComment } from "~/reviewCommentContext";
import {
  type FileCommentAnnotationEntry,
  type FileCommentLineAnnotation,
  nextFileCommentId,
  normalizeFileCommentRange,
  remapFileCommentAnnotations,
} from "../fileCommentAnnotations";

function keepEntries(
  annotations: ReadonlyArray<FileCommentLineAnnotation>,
  keep: (entry: FileCommentAnnotationEntry) => boolean,
): FileCommentLineAnnotation[] {
  return annotations.flatMap((annotation) => {
    const entries = annotation.metadata.entries.filter(keep);
    return entries.length > 0 ? [{ ...annotation, metadata: { entries } }] : [];
  });
}

/** Opens an empty comment on `draftEntry`'s last line, in place of the one that was open. */
function withDraftEntry(
  annotations: ReadonlyArray<FileCommentLineAnnotation>,
  draftEntry: FileCommentAnnotationEntry,
): FileCommentLineAnnotation[] {
  const { endLine } = draftEntry;
  const withoutDraft = keepEntries(annotations, (entry) => entry.kind !== "draft");
  const existingIndex = withoutDraft.findIndex(
    (annotation) => annotation.lineNumber === endLine,
  );
  if (existingIndex < 0) {
    return [
      ...withoutDraft,
      {
        lineNumber: endLine,
        metadata: { entries: [draftEntry] },
      },
    ];
  }
  return withoutDraft.map((annotation, index) =>
    index === existingIndex
      ? {
          ...annotation,
          metadata: { entries: [...annotation.metadata.entries, draftEntry] },
        }
      : annotation,
  );
}

/** Turns the open form of `entryId` into a comment that says `text`. */
function withCommentText(
  annotations: ReadonlyArray<FileCommentLineAnnotation>,
  entryId: string,
  text: string,
): FileCommentLineAnnotation[] {
  return annotations.map((annotation) => ({
    ...annotation,
    metadata: {
      entries: annotation.metadata.entries.map((annotationEntry) =>
        annotationEntry.id === entryId
          ? { ...annotationEntry, kind: "comment", text }
          : annotationEntry,
      ),
    },
  }));
}

interface FileCommentsInput {
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly relativePath: string;
  readonly contents: string;
  readonly setSelectedRange: (range: SelectedLineRange | null) => void;
}

/** The comments written on a file's lines: drawn in the file, sent with the next message. */
export function useFileComments({
  composerDraftTarget,
  relativePath,
  contents,
  setSelectedRange,
}: FileCommentsInput) {
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const removeReviewComment = useComposerDraftStore((store) => store.removeReviewComment);
  const [lineAnnotations, setLineAnnotations] = useState<FileCommentLineAnnotation[]>([]);

  const saveComment = useCallback(
    (entry: FileCommentAnnotationEntry, text: string, fileContents: string) => {
      addReviewComment(
        composerDraftTarget,
        buildFileReviewComment({
          id: entry.id,
          filePath: relativePath,
          startLine: entry.startLine,
          endLine: entry.endLine,
          text,
          contents: fileContents,
        }),
      );
    },
    [addReviewComment, composerDraftTarget, relativePath],
  );

  // An edit above a comment moves the lines it is about.
  const followEdit = useCallback(
    (fileContents: string, editedAnnotations: FileCommentLineAnnotation[]) => {
      const remapped = remapFileCommentAnnotations(editedAnnotations);
      setLineAnnotations(remapped);
      for (const annotation of remapped) {
        for (const entry of annotation.metadata.entries) {
          if (entry.kind === "comment") saveComment(entry, entry.text, fileContents);
        }
      }
    },
    [saveComment],
  );

  const removeAnnotationEntry = useCallback(
    (entryId: string) => {
      setSelectedRange(null);
      removeReviewComment(composerDraftTarget, entryId);
      setLineAnnotations((current) => keepEntries(current, (entry) => entry.id !== entryId));
    },
    [composerDraftTarget, removeReviewComment, setSelectedRange],
  );

  const submitAnnotationEntry = useCallback(
    (entryId: string, text: string) => {
      setSelectedRange(null);
      const entry = lineAnnotations
        .flatMap((annotation) => annotation.metadata.entries)
        .find((candidate) => candidate.id === entryId);
      if (entry) saveComment(entry, text, contents);
      setLineAnnotations((current) => withCommentText(current, entryId, text));
    },
    [contents, lineAnnotations, saveComment, setSelectedRange],
  );

  const beginComment = useCallback((range: SelectedLineRange) => {
    const { startLine, endLine } = normalizeFileCommentRange(range);
    const draftEntry: FileCommentAnnotationEntry = {
      id: nextFileCommentId(),
      kind: "draft",
      startLine,
      endLine,
      text: "",
    };
    setLineAnnotations((current) => withDraftEntry(current, draftEntry));
  }, []);
  const hasOpenCommentForm = lineAnnotations.some((annotation) =>
    annotation.metadata.entries.some((entry) => entry.kind === "draft"),
  );
  return {
    lineAnnotations,
    hasOpenCommentForm,
    followEdit,
    beginComment,
    submitAnnotationEntry,
    removeAnnotationEntry,
  };
}

export type FileComments = ReturnType<typeof useFileComments>;
