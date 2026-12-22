import type { ScopedThreadRef } from "@loop/contracts";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { Code2, Eye, FolderTree, Globe2 } from "lucide-react";
import { useCallback, type ReactNode } from "react";
import { isBrowserPreviewFile, openFileInPreview } from "~/browser/openFileInPreview";
import { OpenInPicker } from "~/components/chat/OpenInPicker";
import { isPreviewSupportedInRuntime } from "~/previewStateStore";
import { Toggle } from "~/components/ui/toggle";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";
import { FileBreadcrumbs } from "./FileBreadcrumbs";
import type { FilePreviewPanelProps } from "./types";
import type { DocumentRendering } from "./useDocumentRendering";

interface FilePreviewToolbarProps
  extends Pick<
    FilePreviewPanelProps,
    "environmentId" | "projectName" | "threadRef" | "keybindings" | "availableEditors"
  > {
  relativePath: string;
  absolutePath: string;
  rendering: DocumentRendering;
  explorerOpen: boolean;
  onToggleExplorer: () => void;
}

export function FilePreviewToolbar({
  environmentId,
  projectName,
  relativePath,
  absolutePath,
  threadRef,
  keybindings,
  availableEditors,
  rendering: { toggleLabels, renderDocument, setRenderDocument },
  explorerOpen,
  onToggleExplorer,
}: FilePreviewToolbarProps) {
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const openInBrowser = useOpenInBrowser(threadRef, absolutePath);
  const canOpenInBrowser = isPreviewSupportedInRuntime() && isBrowserPreviewFile(relativePath);

  return (
    <div className="surface-subheader gap-2 px-3" data-surface-subheader>
      <FileBreadcrumbs projectName={projectName} relativePath={relativePath} />
      {environmentId === primaryEnvironmentId ? (
        <OpenInPicker
          environmentId={environmentId}
          keybindings={keybindings}
          availableEditors={availableEditors}
          openInCwd={absolutePath}
          compact
          enableShortcut={false}
        />
      ) : null}
      {toggleLabels ? (
        <ToolbarToggle
          label={renderDocument ? toggleLabels.source : toggleLabels.rendered}
          pressed={renderDocument}
          onPressedChange={setRenderDocument}
        >
          {renderDocument ? <Code2 className="size-3.5" /> : <Eye className="size-3.5" />}
        </ToolbarToggle>
      ) : null}
      {canOpenInBrowser ? (
        <ToolbarToggle
          label="Open file in preview browser"
          pressed={false}
          onPressedChange={openInBrowser}
        >
          <Globe2 className="size-3.5" />
        </ToolbarToggle>
      ) : null}
      <ToolbarToggle
        label={explorerOpen ? "Hide file explorer" : "Show file explorer"}
        pressed={explorerOpen}
        onPressedChange={onToggleExplorer}
      >
        <FolderTree className="size-3.5" />
      </ToolbarToggle>
    </div>
  );
}

function ToolbarToggle({
  label,
  pressed,
  onPressedChange,
  children,
}: {
  label: string;
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Toggle
            className="shrink-0"
            pressed={pressed}
            onPressedChange={onPressedChange}
            aria-label={label}
            variant="ghost"
            size="sm"
          >
            {children}
          </Toggle>
        }
      />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

function useOpenInBrowser(threadRef: ScopedThreadRef, absolutePath: string): () => void {
  const openPreview = useAtomCommand(previewEnvironment.open, {
    reportFailure: false,
  });
  return useCallback(() => {
    void (async () => {
      const result = await openFileInPreview({ threadRef, filePath: absolutePath, openPreview });
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) {
        return;
      }
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Unable to open file in browser",
          description: error instanceof Error ? error.message : "An error occurred.",
        }),
      );
    })();
  }, [absolutePath, openPreview, threadRef]);
}
