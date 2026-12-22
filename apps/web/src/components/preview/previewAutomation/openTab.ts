import type {
  PreviewAutomationOpenInput,
  PreviewAutomationStatus,
  PreviewSessionSnapshot,
} from "@loop/contracts";
import {
  applyPreviewServerSnapshot,
  readThreadPreviewState,
  updatePreviewServerSnapshot,
  type ThreadPreviewState,
} from "~/previewStateStore";
import { usePreviewMiniPlayerStore } from "~/previewMiniPlayerStore";
import { resolveBrowserNavigationTarget } from "~/browser/browserTargetResolver";
import { runBrowserViewportMutation } from "~/browser/browserViewportActions";
import { previewRuntimeTabId } from "~/browser/previewRuntimeTabId";
import { previewBridge } from "../previewBridge";
import {
  previewAutomationDefaultViewport,
  previewAutomationOpenNeedsOverlay,
  shouldOpenPreviewMiniPlayer,
} from "../previewAutomationOpenReadiness";
import {
  assertPreviewRuntimeCurrent,
  waitForNavigationReadiness,
} from "../previewNavigationReadiness";
import { resolvePreviewAutomationOpenTab } from "../previewAutomationTarget";
import { currentStatus } from "./currentStatus";
import { type PreviewAutomationRequestContext, raiseAtomCommandFailure } from "./requestContext";
import { waitForDesktopOverlay, waitForPreviewPresentation } from "./surfaceReadiness";

interface OpenedTab {
  readonly tabId: string;
  readonly snapshot: PreviewSessionSnapshot | undefined;
  readonly reused: boolean;
}

const reuseOrCreateTab = async (
  context: PreviewAutomationRequestContext,
  state: ThreadPreviewState,
  input: PreviewAutomationOpenInput,
  resolvedInputUrl: string | undefined,
): Promise<OpenedTab> => {
  const { environmentId, request, threadRef } = context;
  const existingTabId = resolvePreviewAutomationOpenTab(
    state,
    request.tabId,
    input.reuseExistingTab ?? true,
  );
  context.tabId = existingTabId;
  if (existingTabId) {
    return {
      tabId: existingTabId,
      snapshot: state.sessions[existingTabId] ?? state.snapshot ?? undefined,
      reused: true,
    };
  }
  const result = await context.open({
    environmentId,
    input: {
      threadId: request.threadId,
      ...(resolvedInputUrl ? { url: resolvedInputUrl } : {}),
    },
  });
  if (result._tag === "Failure") {
    return raiseAtomCommandFailure(result);
  }
  const snapshot = result.value;
  applyPreviewServerSnapshot(threadRef, snapshot);
  context.tabId = snapshot.tabId;
  return { tabId: snapshot.tabId, snapshot, reused: false };
};

/** Gives a new tab the automation viewport and returns the tab's latest snapshot. */
const applyDefaultViewport = async (
  { environmentId, request, resize, threadRef }: PreviewAutomationRequestContext,
  tab: OpenedTab,
  runtimeTabId: string,
): Promise<PreviewSessionSnapshot | undefined> => {
  if (!tab.snapshot) return undefined;
  const defaultViewport = previewAutomationDefaultViewport(tab.reused, tab.snapshot);
  if (!defaultViewport) return tab.snapshot;
  const resizeResult = await runBrowserViewportMutation(runtimeTabId, async () => {
    assertPreviewRuntimeCurrent(threadRef, tab.tabId, runtimeTabId, request);
    return await resize({
      environmentId,
      input: {
        threadId: request.threadId,
        tabId: tab.tabId,
        viewport: defaultViewport,
      },
    });
  });
  if (resizeResult._tag === "Failure") {
    return raiseAtomCommandFailure(resizeResult);
  }
  updatePreviewServerSnapshot(threadRef, resizeResult.value);
  return resizeResult.value;
};

export const openPreviewTab = async (
  context: PreviewAutomationRequestContext,
  state: ThreadPreviewState,
): Promise<PreviewAutomationStatus> => {
  const { environmentId, request, threadRef } = context;
  const input = request.input as PreviewAutomationOpenInput;
  const resolvedInputUrl = input.url
    ? resolveBrowserNavigationTarget(environmentId, {
        kind: "url",
        url: input.url,
      }).resolvedUrl
    : undefined;
  const tab = await reuseOrCreateTab(context, state, input, resolvedInputUrl);
  const activeTabId = tab.tabId;
  const activeRuntimeTabId = previewRuntimeTabId(
    threadRef,
    readThreadPreviewState(threadRef).serverEpoch,
    activeTabId,
  );
  const activeSnapshot = await applyDefaultViewport(context, tab, activeRuntimeTabId);
  const shouldPresentPreview = shouldOpenPreviewMiniPlayer(input);
  if (shouldPresentPreview) {
    usePreviewMiniPlayerStore.getState().open(threadRef, activeTabId);
  }
  if (activeSnapshot && previewAutomationOpenNeedsOverlay(input, activeSnapshot)) {
    await waitForDesktopOverlay(
      threadRef,
      request.requestId,
      activeTabId,
      activeRuntimeTabId,
      request.operation,
      request.timeoutMs,
    );
  }
  if (shouldPresentPreview) {
    // React commits the thread-bound surface asynchronously. Settle
    // briefly so active-thread opens report visible=true, without
    // turning a background thread's offscreen mini player into an
    // operation failure.
    await waitForPreviewPresentation(activeRuntimeTabId);
  }
  if (tab.reused && resolvedInputUrl && previewBridge) {
    assertPreviewRuntimeCurrent(threadRef, activeTabId, activeRuntimeTabId, request);
    await previewBridge.navigate(activeRuntimeTabId, resolvedInputUrl);
    await waitForNavigationReadiness(
      threadRef,
      request.requestId,
      activeTabId,
      activeRuntimeTabId,
      request.operation,
      "load",
      request.timeoutMs,
    );
  }
  return await currentStatus(threadRef, activeTabId);
};
