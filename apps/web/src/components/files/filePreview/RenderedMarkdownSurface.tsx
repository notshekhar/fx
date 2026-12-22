import type { ScopedThreadRef } from "@loop/contracts";
import ChatMarkdown from "~/components/ChatMarkdown";
import { useComposerDraftStore } from "~/composerDraftStore";
import { buildFileReviewComment } from "~/reviewCommentContext";
import { nextFileCommentId } from "../fileCommentAnnotations";
import { MarkdownCommentLayer } from "../MarkdownCommentLayer";
import { setMarkdownTaskChecked } from "../filePreviewMode";
import {
  getOptimisticProjectFileQueryData,
  setProjectFileQueryData,
} from "../projectFilesQueryState";
import type { EditableFileSurfaceProps } from "./types";
import { useFileSaveCoordinator } from "./useFileSaveCoordinator";

export function RenderedMarkdownSurface({
  environmentId,
  cwd,
  relativePath,
  contents,
  threadRef,
  onPendingChange,
  composerDraftTarget,
}: Omit<
  EditableFileSurfaceProps,
  "resolvedTheme" | "revealLine" | "revealRequestId" | "wordWrap" | "onPostRender"
> & {
  threadRef: ScopedThreadRef;
}) {
  const addReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const saveCoordinator = useFileSaveCoordinator({
    environmentId,
    cwd,
    relativePath,
    onPendingChange,
  });

  return (
    // The comment layer owns the scroller: the floating button is positioned
    // against the scrolled content, so it has to move with it.
    <MarkdownCommentLayer
      onComment={({ startLine, endLine, text }) =>
        addReviewComment(
          composerDraftTarget,
          buildFileReviewComment({
            id: nextFileCommentId(),
            filePath: relativePath,
            startLine,
            endLine,
            text,
            contents,
          }),
        )
      }
    >
      <ChatMarkdown
        text={contents}
        cwd={cwd}
        threadRef={threadRef}
        sourceLines
        className="mx-auto max-w-4xl px-6 py-5"
        onTaskListChange={({ markerOffset, checked }) => {
          const currentContents =
            getOptimisticProjectFileQueryData(environmentId, cwd, relativePath)?.contents ??
            contents;
          const nextContents = setMarkdownTaskChecked(currentContents, markerOffset, checked);
          if (nextContents === currentContents) return;
          setProjectFileQueryData(environmentId, cwd, relativePath, nextContents);
          saveCoordinator.change(nextContents);
        }}
      />
    </MarkdownCommentLayer>
  );
}
