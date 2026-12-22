import type { ScopedThreadRef } from "@loop/contracts";
import { useCallback } from "react";
import { selectThreadPreviewMiniPlayer, usePreviewMiniPlayerStore } from "~/previewMiniPlayerStore";
import { useRightPanelStore } from "~/rightPanelStore";
import { previewBridge } from "../previewBridge";
import { showPreviewError } from "./previewErrorToast";
import type { PreviewTab } from "./usePreviewTab";

/** The two ways to pop the preview out: the in-app mini player and the native window. */
export function usePictureInPicture(
  threadRef: ScopedThreadRef,
  { tabId, runtimeTabId, desktopOverlay }: PreviewTab,
) {
  const miniPlayer = usePreviewMiniPlayerStore((state) =>
    selectThreadPreviewMiniPlayer(state.byThreadKey, threadRef),
  );
  const handlePictureInPicture = useCallback(() => {
    if (!tabId) return;
    if (miniPlayer?.tabId === tabId) {
      usePreviewMiniPlayerStore.getState().close(threadRef);
      return;
    }
    usePreviewMiniPlayerStore.getState().open(threadRef, tabId);
    useRightPanelStore.getState().close(threadRef);
  }, [miniPlayer?.tabId, tabId, threadRef]);

  const handleNativePictureInPicture = useCallback(() => {
    if (!previewBridge || !runtimeTabId) return;
    const operation = desktopOverlay?.pictureInPicture
      ? previewBridge.pictureInPicture.close
      : previewBridge.pictureInPicture.open;
    void operation(runtimeTabId).catch((error) =>
      showPreviewError("Unable to update popped-out preview", error),
    );
  }, [desktopOverlay?.pictureInPicture, runtimeTabId]);

  return {
    miniPlayerOpen: miniPlayer?.tabId === tabId,
    handlePictureInPicture,
    handleNativePictureInPicture,
  };
}
