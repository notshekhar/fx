import { isWorkspaceImagePreviewPath } from "@loop/shared/filePreview";
import { useDiffWorkers } from "../diffWorkerDemand";
import { cn } from "~/lib/utils";
import { resolvePathLinkTarget } from "~/pathLinks";
import FileBrowserPanel from "./FileBrowserPanel";
import { binaryPreviewKind } from "./filePreviewMode";
import { useProjectFileQuery } from "./projectFilesQueryState";
import { FileContents } from "./filePreview/FileContents";
import { FilePreviewToolbar } from "./filePreview/FilePreviewToolbar";
import type { FilePreviewPanelProps } from "./filePreview/types";
import { useDocumentRendering } from "./filePreview/useDocumentRendering";
import { useExplorerOpen } from "./filePreview/useExplorerOpen";
import { useFileLineReveal } from "./filePreview/useFileLineReveal";

export default function FilePreviewPanel({
  environmentId,
  cwd,
  projectName,
  relativePath,
  threadRef,
  composerDraftTarget,
  keybindings,
  availableEditors,
  revealLine,
  revealRequestId,
  onOpenFile,
  onPendingChange,
}: FilePreviewPanelProps) {
  useDiffWorkers();
  const isImage = relativePath !== null && isWorkspaceImagePreviewPath(relativePath);
  const binaryKind = relativePath ? binaryPreviewKind(relativePath) : null;
  const file = useProjectFileQuery(environmentId, cwd, relativePath, !isImage && binaryKind === null);
  const { explorerOpen, toggleExplorer } = useExplorerOpen();
  const rendering = useDocumentRendering(relativePath, revealLine, revealRequestId);
  const absolutePath = relativePath ? resolvePathLinkTarget(relativePath, cwd) : null;
  const onFilePostRender = useFileLineReveal(relativePath, revealLine, revealRequestId);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      {relativePath && absolutePath ? (
        <FilePreviewToolbar
          environmentId={environmentId}
          projectName={projectName}
          relativePath={relativePath}
          absolutePath={absolutePath}
          threadRef={threadRef}
          keybindings={keybindings}
          availableEditors={availableEditors}
          rendering={rendering}
          explorerOpen={explorerOpen}
          onToggleExplorer={toggleExplorer}
        />
      ) : null}
      {relativePath && file.data?.truncated ? (
        <div className="shrink-0 border-b border-amber-500/20 bg-amber-500/8 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
          Preview limited to the first 1 MB of a {file.data.byteLength.toLocaleString()} byte file.
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          className={cn(
            "min-w-0 flex-1 flex-col overflow-hidden",
            relativePath ? "flex" : "hidden",
          )}
        >
          {relativePath && absolutePath ? (
            <FileContents
              environmentId={environmentId}
              cwd={cwd}
              relativePath={relativePath}
              absolutePath={absolutePath}
              threadRef={threadRef}
              composerDraftTarget={composerDraftTarget}
              revealRequestId={revealRequestId}
              file={file}
              isImage={isImage}
              binaryKind={binaryKind}
              renderedKind={rendering.renderDocument ? rendering.renderedKind : null}
              onPostRender={onFilePostRender}
              onPendingChange={onPendingChange}
            />
          ) : null}
        </div>
        {explorerOpen || relativePath === null ? (
          <aside
            className={cn(
              "flex min-h-0 shrink-0 bg-background",
              relativePath
                ? "w-[min(22rem,46%)] min-w-64 border-l border-border/60"
                : "min-w-0 flex-1",
            )}
          >
            <FileBrowserPanel
              key={`${environmentId}:${cwd}`}
              environmentId={environmentId}
              cwd={cwd}
              projectName={projectName}
              selectedPath={relativePath}
              selectedPathRevealId={revealRequestId}
              onOpenFile={onOpenFile}
            />
          </aside>
        ) : null}
      </div>
    </div>
  );
}
