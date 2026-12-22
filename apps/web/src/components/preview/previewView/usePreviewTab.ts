import type { ScopedThreadRef } from "@loop/contracts";
import { useThreadPreviewState } from "~/previewStateStore";
import { previewRuntimeTabId } from "~/browser/previewRuntimeTabId";

/** The tab this view shows, with what the server and the desktop shell know about it. */
export function usePreviewTab(
  threadRef: ScopedThreadRef,
  requestedTabId: string | null | undefined,
) {
  const previewState = useThreadPreviewState(threadRef);
  const tabId = requestedTabId ?? previewState.activeTabId;
  const runtimeTabId = tabId
    ? previewRuntimeTabId(threadRef, previewState.serverEpoch, tabId)
    : null;
  const snapshot = tabId ? (previewState.sessions[tabId] ?? null) : null;
  const desktopOverlay = tabId ? (previewState.desktopByTabId[tabId] ?? null) : null;
  const navStatus = snapshot?.navStatus ?? { _tag: "Idle" as const };
  return {
    tabId,
    runtimeTabId,
    snapshot,
    desktopOverlay,
    navStatus,
    recentlySeenUrls: previewState.recentlySeenUrls,
  };
}

export type PreviewTab = ReturnType<typeof usePreviewTab>;
