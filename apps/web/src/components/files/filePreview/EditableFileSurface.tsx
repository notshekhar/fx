import type { SelectedLineRange } from "@pierre/diffs";
import { EditProvider, File, Virtualizer } from "@pierre/diffs/react";
import { useDiffWorkers } from "../../diffWorkerDemand";
import { useCallback, useRef } from "react";
import { resolveDiffThemeName } from "~/lib/diffRendering";
import {
  type FileCommentAnnotationGroup,
  type FileCommentLineAnnotation,
  formatFileCommentRange,
} from "../fileCommentAnnotations";
import { LocalCommentAnnotation } from "../LocalCommentAnnotation";
import { projectFileEditorCacheKey } from "../fileContentRevision";
import { FILE_VIEW_CSS } from "./fileLinkReveal";
import type { EditableFileSurfaceProps } from "./types";
import { type FileComments, useFileComments } from "./useFileComments";
import { useFileEditor } from "./useFileEditor";
import { useFileSaveCoordinator } from "./useFileSaveCoordinator";
import { useFileSelection, useSelectionPostRender } from "./useFileSelection";
import { useSurfaceShortcuts } from "./useSurfaceShortcuts";

export function EditableFileSurface({
  environmentId,
  cwd,
  relativePath,
  composerDraftTarget,
  contents,
  resolvedTheme,
  revealRequestId,
  wordWrap,
  onPostRender,
  onPendingChange,
}: EditableFileSurfaceProps) {
  const diffsReady = useDiffWorkers();
  const { selectedRange, setSelectedRange } = useFileSelection(revealRequestId);
  const saveCoordinator = useFileSaveCoordinator({
    environmentId,
    cwd,
    relativePath,
    onPendingChange,
  });
  const comments = useFileComments({
    composerDraftTarget,
    relativePath,
    contents,
    setSelectedRange,
  });
  const { lineAnnotations, hasOpenCommentForm, beginComment } = comments;
  const editor = useFileEditor({
    environmentId,
    cwd,
    relativePath,
    saveCoordinator,
    followEdit: comments.followEdit,
  });
  const surfaceRef = useRef<HTMLDivElement>(null);
  // diffsReady: the surface mounts a frame later, once the pool is up.
  useSurfaceShortcuts({
    surfaceRef,
    surfaceReady: diffsReady,
    editor,
    hasOpenCommentForm,
    setSelectedRange,
    saveCoordinator,
  });
  const handleLineSelectionEnd = useCallback(
    (range: SelectedLineRange | null) => {
      setSelectedRange(range);
      if (range) {
        beginComment(range);
      }
    },
    [beginComment, setSelectedRange],
  );
  const handlePostRender = useSelectionPostRender(onPostRender, selectedRange);

  if (!diffsReady) return null;
  return (
    <EditProvider editor={editor}>
      <div ref={surfaceRef} className="flex min-h-0 flex-1">
        <Virtualizer
          className="file-preview-virtualizer min-h-0 flex-1 overflow-auto"
          config={{
            overscrollSize: 600,
            intersectionObserverMargin: 1200,
          }}
        >
          <File<FileCommentAnnotationGroup>
            file={{
              name: relativePath,
              contents,
              cacheKey: projectFileEditorCacheKey(
                environmentId,
                cwd,
                relativePath,
                contents,
                editor.getFile(),
              ),
            }}
            options={{
              disableFileHeader: true,
              enableGutterUtility: !hasOpenCommentForm,
              enableLineSelection: !hasOpenCommentForm,
              onGutterUtilityClick: setSelectedRange,
              onLineSelectionChange: setSelectedRange,
              onLineSelectionEnd: handleLineSelectionEnd,
              overflow: wordWrap ? "wrap" : "scroll",
              theme: resolveDiffThemeName(resolvedTheme),
              themeType: resolvedTheme,
              unsafeCSS: FILE_VIEW_CSS,
              onPostRender: handlePostRender,
            }}
            selectedLines={selectedRange}
            lineAnnotations={lineAnnotations}
            renderAnnotation={(annotation) => (
              <FileCommentEntries annotation={annotation} comments={comments} />
            )}
            className="min-h-full"
            contentEditable
          />
        </Virtualizer>
      </div>
    </EditProvider>
  );
}

function FileCommentEntries({
  annotation,
  comments: { removeAnnotationEntry, submitAnnotationEntry },
}: {
  annotation: FileCommentLineAnnotation;
  comments: FileComments;
}) {
  return (
    <div className="py-1">
      {annotation.metadata.entries.map((entry) => (
        <LocalCommentAnnotation
          key={entry.id}
          kind={entry.kind}
          rangeLabel={formatFileCommentRange(entry.startLine, entry.endLine)}
          text={entry.text}
          onCancel={() => removeAnnotationEntry(entry.id)}
          onComment={(text) => submitAnnotationEntry(entry.id, text)}
          onDelete={() => removeAnnotationEntry(entry.id)}
        />
      ))}
    </div>
  );
}
