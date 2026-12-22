import { useCallback } from "react";
import { previewBridge } from "../previewBridge";

export function usePreviewZoom(runtimeTabId: string | null) {
  const handleZoomIn = useCallback(() => {
    if (previewBridge && runtimeTabId) void previewBridge.zoomIn(runtimeTabId);
  }, [runtimeTabId]);

  const handleZoomOut = useCallback(() => {
    if (previewBridge && runtimeTabId) void previewBridge.zoomOut(runtimeTabId);
  }, [runtimeTabId]);

  const handleResetZoom = useCallback(() => {
    if (previewBridge && runtimeTabId) void previewBridge.resetZoom(runtimeTabId);
  }, [runtimeTabId]);
  return { onZoomIn: handleZoomIn, onZoomOut: handleZoomOut, onResetZoom: handleResetZoom };
}
