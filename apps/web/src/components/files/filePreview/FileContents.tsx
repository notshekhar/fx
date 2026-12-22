import type { ScopedThreadRef } from "@loop/contracts";
import { File, Virtualizer } from "@pierre/diffs/react";
import { LoaderCircle } from "lucide-react";
import { useClientSettings } from "~/hooks/useSettings";
import { useTheme } from "~/hooks/useTheme";
import { resolveDiffThemeName } from "~/lib/diffRendering";
import { projectFileCacheKey } from "../fileContentRevision";
import { BinaryFilePreview } from "../BinaryFilePreview";
import { binaryPreviewKind, renderedPreviewKind } from "../filePreviewMode";
import { DelimitedTablePreview, HtmlPreview } from "../RenderedDocumentPreview";
import { useProjectFileQuery } from "../projectFilesQueryState";
import { EditableFileSurface } from "./EditableFileSurface";
import { RenderedMarkdownSurface } from "./RenderedMarkdownSurface";
import { WorkspaceImagePreview } from "./WorkspaceImagePreview";
import { FILE_VIEW_CSS } from "./fileLinkReveal";
import type { EditableFileSurfaceProps } from "./types";

interface FileContentsProps
  extends Pick<
    EditableFileSurfaceProps,
    | "environmentId"
    | "cwd"
    | "relativePath"
    | "composerDraftTarget"
    | "revealRequestId"
    | "onPostRender"
    | "onPendingChange"
  > {
  absolutePath: string;
  threadRef: ScopedThreadRef;
  file: ReturnType<typeof useProjectFileQuery>;
  isImage: boolean;
  binaryKind: ReturnType<typeof binaryPreviewKind>;
  /** How to draw the document rendered, or null to show its source. */
  renderedKind: ReturnType<typeof renderedPreviewKind>;
}

/** The open file: a picture, a binary viewer, a rendered document or its source. */
export function FileContents(props: FileContentsProps) {
  const { environmentId, relativePath, absolutePath, threadRef, file, isImage, binaryKind } = props;
  if (isImage) {
    return (
      <WorkspaceImagePreview
        key={absolutePath}
        environmentId={environmentId}
        threadRef={threadRef}
        absolutePath={absolutePath}
        alt={relativePath}
      />
    );
  }
  if (binaryKind) {
    return (
      <BinaryFilePreview
        key={absolutePath}
        kind={binaryKind}
        environmentId={environmentId}
        threadRef={threadRef}
        absolutePath={absolutePath}
        name={relativePath}
      />
    );
  }
  if (file.data) return <TextFileContents {...props} data={file.data} />;
  if (file.error) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-xs leading-relaxed text-destructive">
        {file.error}
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
      <LoaderCircle className="size-5 animate-spin" />
    </div>
  );
}

type FileData = NonNullable<FileContentsProps["file"]["data"]>;

function TextFileContents({
  environmentId,
  cwd,
  relativePath,
  threadRef,
  composerDraftTarget,
  revealRequestId,
  renderedKind,
  onPostRender,
  onPendingChange,
  data,
}: FileContentsProps & { data: FileData }) {
  const { resolvedTheme } = useTheme();
  const wordWrap = useClientSettings((settings) => settings.wordWrap);
  if (renderedKind === "html") {
    return <HtmlPreview contents={data.contents} title={relativePath} />;
  }
  if (renderedKind === "table") {
    return <DelimitedTablePreview contents={data.contents} path={relativePath} />;
  }
  if (renderedKind !== null) {
    return (
      <RenderedMarkdownSurface
        environmentId={environmentId}
        cwd={cwd}
        relativePath={relativePath}
        threadRef={threadRef}
        composerDraftTarget={composerDraftTarget}
        contents={data.contents}
        onPendingChange={onPendingChange}
      />
    );
  }
  if (data.truncated) {
    return (
      <TruncatedFileSurface
        key={`${relativePath}:${resolvedTheme}:${data.byteLength}`}
        cwd={cwd}
        relativePath={relativePath}
        contents={data.contents}
        resolvedTheme={resolvedTheme}
        wordWrap={wordWrap}
        onPostRender={onPostRender}
      />
    );
  }
  return (
    <EditableFileSurface
      key={`${relativePath}:${resolvedTheme}`}
      environmentId={environmentId}
      cwd={cwd}
      relativePath={relativePath}
      composerDraftTarget={composerDraftTarget}
      contents={data.contents}
      resolvedTheme={resolvedTheme}
      revealRequestId={revealRequestId}
      wordWrap={wordWrap}
      onPostRender={onPostRender}
      onPendingChange={onPendingChange}
    />
  );
}

/** A file too big to load whole is shown, not edited: saving it would cut the rest off. */
function TruncatedFileSurface({
  cwd,
  relativePath,
  contents,
  resolvedTheme,
  wordWrap,
  onPostRender,
}: Pick<
  EditableFileSurfaceProps,
  "cwd" | "relativePath" | "contents" | "resolvedTheme" | "wordWrap" | "onPostRender"
>) {
  return (
    <Virtualizer
      className="file-preview-virtualizer min-h-0 flex-1 overflow-auto"
      config={{
        overscrollSize: 600,
        intersectionObserverMargin: 1200,
      }}
    >
      <File
        file={{
          name: relativePath,
          contents,
          cacheKey: projectFileCacheKey(cwd, relativePath, contents),
        }}
        options={{
          disableFileHeader: true,
          overflow: wordWrap ? "wrap" : "scroll",
          theme: resolveDiffThemeName(resolvedTheme),
          themeType: resolvedTheme,
          unsafeCSS: FILE_VIEW_CSS,
          onPostRender,
        }}
        className="min-h-full"
      />
    </Virtualizer>
  );
}
