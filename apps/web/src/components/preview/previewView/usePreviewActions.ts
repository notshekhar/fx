import { useEffect, useState } from "react";
import { subscribePreviewAction } from "../previewActionBus";

/** Runs the preview's keyboard actions; returns a number that grows each time the URL should take focus. */
export function usePreviewActions({
  visible,
  onRefresh,
  onZoomIn,
  onZoomOut,
  onResetZoom,
}: {
  visible: boolean;
  onRefresh: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
}) {
  const [focusUrlNonce, setFocusUrlNonce] = useState<number | undefined>(undefined);

  // Subscribe only while visible; `toggle-panel` is owned by ChatView's
  // URL-aware handler regardless of whether the panel is currently mounted.
  useEffect(() => {
    if (!visible) return;
    return subscribePreviewAction((action) => {
      switch (action) {
        case "refresh":
          onRefresh();
          return;
        case "focus-url":
          setFocusUrlNonce((value) => (value ?? 0) + 1);
          return;
        case "zoom-in":
          onZoomIn();
          return;
        case "zoom-out":
          onZoomOut();
          return;
        case "reset-zoom":
          onResetZoom();
          return;
        case "toggle-panel":
          return;
      }
    });
  }, [onRefresh, onResetZoom, onZoomIn, onZoomOut, visible]);

  return focusUrlNonce;
}
