import { squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import type { EnvironmentId, PreviewAutomationRequest, ScopedThreadRef } from "@loop/contracts";
import { readThreadPreviewState } from "~/previewStateStore";
import { previewRuntimeTabId } from "~/browser/previewRuntimeTabId";
import { previewBridge } from "../previewBridge";
import { PreviewAutomationTargetUnavailableError } from "../previewAutomationErrors";
import { waitForDesktopOverlay } from "./surfaceReadiness";
import type { PreviewAutomationCommands } from "./usePreviewAutomationCommands";

/** What every step of one automation request shares. */
export interface PreviewAutomationRequestContext extends PreviewAutomationCommands {
  readonly environmentId: EnvironmentId;
  readonly request: PreviewAutomationRequest;
  readonly threadRef: ScopedThreadRef;
  /**
   * The tab the request is working on. Steps change it as they resolve one, so
   * an error raised later names the tab that was in use when it happened.
   */
  tabId: string | null;
}

export const raiseAtomCommandFailure = (
  result: Parameters<typeof squashAtomCommandFailure>[0],
): never => {
  throw squashAtomCommandFailure(result);
};

export const requireReadyTab = async ({
  environmentId,
  request,
  threadRef,
  tabId,
}: PreviewAutomationRequestContext) => {
  const bridge = previewBridge;
  if (!bridge || !tabId) {
    throw new PreviewAutomationTargetUnavailableError({
      requestId: request.requestId,
      operation: request.operation,
      environmentId,
      threadId: request.threadId,
      tabId,
      bridgeAvailable: Boolean(previewBridge),
    });
  }
  const readyState = readThreadPreviewState(threadRef);
  const runtimeTabId = previewRuntimeTabId(threadRef, readyState.serverEpoch, tabId);
  await waitForDesktopOverlay(
    threadRef,
    request.requestId,
    tabId,
    runtimeTabId,
    request.operation,
    request.timeoutMs,
  );
  return { bridge, tabId, runtimeTabId };
};
