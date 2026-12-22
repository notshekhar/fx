"use client";

import { scopedThreadKey } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import { previewBridge } from "./previewBridge";
import { PreviewChromeRow } from "./PreviewChromeRow";
import { PreviewMoreMenu } from "./PreviewMoreMenu";
import { useLoadingProgress } from "./useLoadingProgress";
import { usePreviewSession } from "./usePreviewSession";
import { PreviewSurface } from "./previewView/PreviewSurface";
import { usePickElement } from "./previewView/usePickElement";
import { usePictureInPicture } from "./previewView/usePictureInPicture";
import { usePreviewActions } from "./previewView/usePreviewActions";
import { usePreviewAddress } from "./previewView/usePreviewAddress";
import { usePreviewCapture } from "./previewView/usePreviewCapture";
import { usePreviewNavigation } from "./previewView/usePreviewNavigation";
import { usePreviewTab } from "./previewView/usePreviewTab";
import { usePreviewViewport } from "./previewView/usePreviewViewport";
import { usePreviewZoom } from "./previewView/usePreviewZoom";

interface Props {
  threadRef: ScopedThreadRef;
  tabId?: string | null;
  configuredUrls?: ReadonlyArray<string> | undefined;
  visible: boolean;
}

/**
 * Single-tab preview surface: chrome row on top, one webview below, empty
 * state when no session exists for the thread.
 */
export function PreviewView({ threadRef, tabId: requestedTabId, configuredUrls, visible }: Props) {
  usePreviewSession(threadRef);

  const tab = usePreviewTab(threadRef, requestedTabId);
  const { tabId, runtimeTabId, snapshot, desktopOverlay, navStatus } = tab;
  const loading = desktopOverlay?.loading ?? navStatus._tag === "Loading";
  const isUnreachable = navStatus._tag === "LoadFailed";
  const loadProgress = useLoadingProgress(loading);
  const { url, displayUrl, urlHistory } = usePreviewAddress(threadRef.environmentId, navStatus);
  const navigation = usePreviewNavigation({ threadRef, runtimeTabId, url });
  const zoom = usePreviewZoom(runtimeTabId);
  const { viewport, handleToggleDeviceToolbar } = usePreviewViewport(threadRef, tab);
  const pictureInPicture = usePictureInPicture(threadRef, tab);
  const { recording, handleCapture } = usePreviewCapture(threadRef, tab);
  const { pickActive, handlePickElement } = usePickElement(threadRef, runtimeTabId);
  const focusUrlNonce = usePreviewActions({
    visible,
    onRefresh: navigation.handleRefresh,
    ...zoom,
  });

  return (
    <div
      className="flex min-h-0 flex-1 flex-col bg-background"
      data-thread-key={scopedThreadKey(threadRef)}
    >
      <PreviewChromeRow
        url={url}
        displayUrl={displayUrl}
        loading={loading}
        loadProgress={loadProgress}
        canGoBack={desktopOverlay?.canGoBack ?? snapshot?.canGoBack ?? false}
        canGoForward={desktopOverlay?.canGoForward ?? snapshot?.canGoForward ?? false}
        refreshDisabled={navStatus._tag === "Idle"}
        focusUrlNonce={focusUrlNonce}
        history={urlHistory}
        onBack={navigation.handleBack}
        onForward={navigation.handleForward}
        onRefresh={navigation.handleRefresh}
        onSubmit={(next) => void navigation.handleSubmitUrl(next)}
        onOpenInBrowser={tabId ? navigation.handleOpenInBrowser : undefined}
        onCapture={previewBridge && tabId ? handleCapture : undefined}
        captureDisabled={!desktopOverlay || isUnreachable}
        recording={recording}
        onPictureInPicture={
          previewBridge && tabId ? pictureInPicture.handlePictureInPicture : undefined
        }
        pictureInPicture={pictureInPicture.miniPlayerOpen}
        pictureInPictureDisabled={!desktopOverlay?.hasWebContents || isUnreachable}
        onPickElement={previewBridge && tabId ? handlePickElement : undefined}
        pickActive={pickActive}
        // Disable when there's no tab (nothing to pick on) OR the page
        // failed to load (a React overlay covers the webview, so the
        // user wouldn't be able to actually click anything underneath).
        pickDisabled={!tabId || isUnreachable}
        pickDisabledReason={
          isUnreachable ? "Page didn't load — pick unavailable until the page renders" : undefined
        }
        trailingActions={
          previewBridge ? (
            <PreviewMoreMenu
              tabId={runtimeTabId}
              hasWebContents={desktopOverlay?.hasWebContents ?? false}
              zoomFactor={desktopOverlay?.zoomFactor ?? 1}
              colorScheme={desktopOverlay?.colorScheme ?? "system"}
              deviceToolbarVisible={viewport._tag !== "fill"}
              onToggleDeviceToolbar={handleToggleDeviceToolbar}
              nativePictureInPicture={desktopOverlay?.pictureInPicture ?? false}
              onNativePictureInPicture={pictureInPicture.handleNativePictureInPicture}
            />
          ) : null
        }
      />

      <PreviewSurface
        threadRef={threadRef}
        tab={tab}
        configuredUrls={configuredUrls}
        visible={visible}
        onOpenServerUrl={navigation.handleOpenServerUrl}
        onReload={navigation.handleRefresh}
      />
    </div>
  );
}
