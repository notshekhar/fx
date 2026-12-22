import {
  FILL_PREVIEW_VIEWPORT,
  type PreviewAutomationResizeInput,
  type PreviewAutomationResizeResult,
  type PreviewRenderedViewportSize,
  type PreviewViewportSetting,
} from "@loop/contracts";
import { resolvePreviewViewport } from "@loop/shared/previewViewport";
import { readThreadPreviewState, updatePreviewServerSnapshot } from "~/previewStateStore";
import { runBrowserViewportMutation } from "~/browser/browserViewportActions";
import { assertPreviewRuntimeCurrent } from "../previewNavigationReadiness";
import { shouldRollbackPreviewViewport } from "../previewViewportRollback";
import { waitForRenderedViewport } from "./renderedViewport";
import {
  type PreviewAutomationRequestContext,
  raiseAtomCommandFailure,
  requireReadyTab,
} from "./requestContext";

type ReadyTab = Awaited<ReturnType<typeof requireReadyTab>>;

const applyViewport = async (
  { environmentId, request, resize, threadRef }: PreviewAutomationRequestContext,
  ready: ReadyTab,
  setting: PreviewViewportSetting,
) =>
  await runBrowserViewportMutation(ready.runtimeTabId, async () => {
    const operationState = assertPreviewRuntimeCurrent(
      threadRef,
      ready.tabId,
      ready.runtimeTabId,
      request,
    );
    const previousSetting = operationState.sessions[ready.tabId]?.viewport ?? FILL_PREVIEW_VIEWPORT;
    const result = await resize({
      environmentId,
      input: {
        threadId: request.threadId,
        tabId: ready.tabId,
        viewport: setting,
      },
    });
    if (result._tag === "Failure") {
      return raiseAtomCommandFailure(result);
    }
    updatePreviewServerSnapshot(threadRef, result.value);
    return {
      previousSetting,
      serverEpoch: operationState.serverEpoch,
    };
  });

/** Puts the previous viewport back, unless something else changed it in the meantime. */
const rollbackViewport = async (
  { environmentId, request, resize, threadRef }: PreviewAutomationRequestContext,
  ready: ReadyTab,
  setting: PreviewViewportSetting,
  applied: Awaited<ReturnType<typeof applyViewport>>,
): Promise<void> => {
  await runBrowserViewportMutation(ready.runtimeTabId, async () => {
    const latestState = readThreadPreviewState(threadRef);
    const latestSetting = latestState.sessions[ready.tabId]?.viewport ?? FILL_PREVIEW_VIEWPORT;
    if (
      shouldRollbackPreviewViewport(
        applied.previousSetting,
        setting,
        latestSetting,
        applied.serverEpoch,
        latestState.serverEpoch,
      )
    ) {
      const rollback = await resize({
        environmentId,
        input: {
          threadId: request.threadId,
          tabId: ready.tabId,
          viewport: applied.previousSetting,
        },
      });
      if (rollback._tag !== "Failure") {
        updatePreviewServerSnapshot(threadRef, rollback.value);
      }
    }
  });
};

export const resizePreviewTab = async (
  context: PreviewAutomationRequestContext,
): Promise<PreviewAutomationResizeResult> => {
  const { environmentId, request, threadRef } = context;
  const ready = await requireReadyTab(context);
  const input = request.input as PreviewAutomationResizeInput;
  const setting = resolvePreviewViewport(input);
  const applied = await applyViewport(context, ready, setting);
  let viewport: PreviewRenderedViewportSize;
  try {
    viewport = await waitForRenderedViewport(
      threadRef,
      ready.tabId,
      ready.runtimeTabId,
      setting,
      input.timeoutMs ?? request.timeoutMs,
      {
        requestId: request.requestId,
        operation: request.operation,
        environmentId,
        threadId: request.threadId,
      },
    );
  } catch (cause) {
    await rollbackViewport(context, ready, setting, applied);
    throw cause;
  }
  return { tabId: ready.tabId, setting, viewport };
};
