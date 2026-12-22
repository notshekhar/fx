import { revealInFileExplorerLabel } from "../fileExplorerLabel";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import type {
  DesktopPreviewBridge,
  DesktopPreviewRecordingArtifact,
  DesktopPreviewScreenshotArtifact,
} from "@loop/contracts";
import { errorDescription } from "./previewErrorToast";

const COPIED_NOTICE_MS = 2_000;

/** Turns a "Copied!" label on, and off again once it has been seen. */
function flashCopied(setCopied: (copied: boolean) => void) {
  setCopied(true);
  window.setTimeout(() => setCopied(false), COPIED_NOTICE_MS);
}

function copyArtifactPath(
  path: string,
  setCopied: (copied: boolean) => void,
  onError: (description: string) => void,
) {
  if (!navigator.clipboard?.writeText) {
    onError("Clipboard API unavailable.");
    return;
  }
  void navigator.clipboard.writeText(path).then(
    () => flashCopied(setCopied),
    (error) => onError(errorDescription(error)),
  );
}

const revealArtifactAction = (bridge: DesktopPreviewBridge, path: string) => ({
  children: revealInFileExplorerLabel(navigator.platform),
  onClick: () => void bridge.revealArtifact(path),
});

const copyAction = (label: string, copied: boolean, onClick: () => void) => ({
  children: copied ? "Copied!" : label,
  disabled: copied,
  onClick,
});

export function showRecordingSavedToast(
  bridge: DesktopPreviewBridge,
  artifact: DesktopPreviewRecordingArtifact,
) {
  let pathCopied = false;
  const revealAction = revealArtifactAction(bridge, artifact.path);

  const savedToast = () =>
    stackedThreadToast({
      type: "success",
      title: "Recording saved",
      actionProps: revealAction,
      data: {
        secondaryActionProps: copyAction("Copy path", pathCopied, copyPath),
        secondaryActionVariant: "outline",
      },
    });
  const setPathCopied = (copied: boolean) => {
    pathCopied = copied;
    toastManager.update(toastId, savedToast());
  };
  const showCopyError = (description: string) =>
    toastManager.update(
      toastId,
      stackedThreadToast({
        type: "error",
        title: "Unable to copy recording path",
        description,
        actionProps: revealAction,
      }),
    );
  const copyPath = () => copyArtifactPath(artifact.path, setPathCopied, showCopyError);

  const toastId = toastManager.add(savedToast());
}

export function showScreenshotSavedToast(
  bridge: DesktopPreviewBridge,
  artifact: DesktopPreviewScreenshotArtifact,
) {
  let pathCopied = false;
  let imageCopied = false;
  const revealAction = revealArtifactAction(bridge, artifact.path);

  const screenshotToast = (
    type: "success" | "error" = "success",
    title = "Screenshot saved",
    description?: string,
  ) =>
    stackedThreadToast({
      type,
      title,
      description,
      actionProps: copyAction("Copy image", imageCopied, copyImage),
      data: {
        additionalActions: [
          { id: "copy-path", props: copyAction("Copy path", pathCopied, copyPath) },
        ],
        secondaryActionProps: revealAction,
        secondaryActionVariant: "outline",
      },
    });
  const showCopyError = (title: string, description: string) =>
    toastManager.update(toastId, screenshotToast("error", title, description));
  const setPathCopied = (copied: boolean) => {
    pathCopied = copied;
    toastManager.update(toastId, screenshotToast());
  };
  const setImageCopied = (copied: boolean) => {
    imageCopied = copied;
    toastManager.update(toastId, screenshotToast());
  };
  const copyPath = () =>
    copyArtifactPath(artifact.path, setPathCopied, (description) =>
      showCopyError("Unable to copy screenshot path", description),
    );
  const copyImage = () =>
    void bridge.copyArtifactToClipboard(artifact.path).then(
      () => flashCopied(setImageCopied),
      (error) => showCopyError("Unable to copy screenshot", errorDescription(error)),
    );

  const toastId = toastManager.add(screenshotToast());
}
