import type { ScopedThreadRef } from "@loop/contracts";
import { useCallback } from "react";
import { previewBridge } from "../previewBridge";
import {
  findActiveBrowserRecordingRuntimeTabId,
  startBrowserRecording,
  stopBrowserRecording,
  useActiveBrowserRecordingTabIds,
} from "~/browser/browserRecording";
import { showRecordingSavedToast, showScreenshotSavedToast } from "./captureToasts";
import { showPreviewError } from "./previewErrorToast";
import type { PreviewTab } from "./usePreviewTab";

/** The runtime tab being recorded for this server tab, which may be one from an earlier epoch. */
function useRecordingRuntimeTabId(
  threadRef: ScopedThreadRef,
  { tabId, runtimeTabId }: PreviewTab,
): string | null {
  "use no memo"; // looks recordings up in a module-level map the compiler cannot track
  const activeRecordingTabIds = useActiveBrowserRecordingTabIds();
  if (!tabId || !runtimeTabId) return null;
  return activeRecordingTabIds.has(runtimeTabId)
    ? runtimeTabId
    : findActiveBrowserRecordingRuntimeTabId(threadRef, tabId);
}

/** Takes a screenshot, or starts and stops a recording, and offers the saved file. */
export function usePreviewCapture(threadRef: ScopedThreadRef, tab: PreviewTab) {
  const { tabId, runtimeTabId } = tab;
  const recordingRuntimeTabId = useRecordingRuntimeTabId(threadRef, tab);

  const handleCapture = useCallback(
    (record: boolean) => {
      if (!previewBridge || !runtimeTabId || !tabId) return;
      const bridge = previewBridge;
      if (recordingRuntimeTabId) {
        void stopBrowserRecording(recordingRuntimeTabId).then(
          (artifact) => {
            if (artifact) showRecordingSavedToast(bridge, artifact);
          },
          (error) => showPreviewError("Unable to stop recording", error),
        );
        return;
      }
      if (record) {
        void startBrowserRecording(runtimeTabId, threadRef, tabId).catch((error) =>
          showPreviewError("Unable to start recording", error),
        );
        return;
      }
      void bridge.captureScreenshot(runtimeTabId).then(
        (artifact) => showScreenshotSavedToast(bridge, artifact),
        (error) => showPreviewError("Unable to capture screenshot", error),
      );
    },
    [recordingRuntimeTabId, runtimeTabId, tabId, threadRef],
  );

  return { recording: recordingRuntimeTabId !== null, handleCapture };
}
