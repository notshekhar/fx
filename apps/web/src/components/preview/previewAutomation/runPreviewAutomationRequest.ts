import type { EnvironmentId, PreviewAutomationRequest, ScopedThreadRef } from "@loop/contracts";
import {
  readThreadPreviewState,
  reconcilePreviewServerSessions,
  type ThreadPreviewState,
} from "~/previewStateStore";
import { holdPreviewAutomation } from "~/browser/previewAutomationHolds";
import { previewEnvironment } from "~/state/preview";
import { PreviewAutomationOperationError } from "../previewAutomationErrors";
import { needsPreviewAutomationSessionSync } from "../previewAutomationTarget";
import { currentStatus } from "./currentStatus";
import { openPreviewTab } from "./openTab";
import { type PreviewAutomationRequestContext, raiseAtomCommandFailure } from "./requestContext";
import { resizePreviewTab } from "./resizeTab";
import { navigatePreviewTab, runPageAction, setPreviewColorScheme } from "./tabOperations";
import { startTabRecording, stopTabRecording } from "./tabRecording";
import type { PreviewAutomationCommands } from "./usePreviewAutomationCommands";

/** The thread's preview state, after fetching its sessions when the request needs them. */
const readSyncedPreviewState = async ({
  environmentId,
  listPreviews,
  registry,
  request,
  threadRef,
}: PreviewAutomationRequestContext): Promise<ThreadPreviewState> => {
  const state = readThreadPreviewState(threadRef);
  if (!needsPreviewAutomationSessionSync(state, request.tabId)) return state;
  const listTarget = {
    environmentId,
    input: { threadId: request.threadId },
  } as const;
  registry.refresh(previewEnvironment.list(listTarget));
  const result = await listPreviews(listTarget);
  if (result._tag === "Failure") {
    return raiseAtomCommandFailure(result);
  }
  reconcilePreviewServerSessions(threadRef, result.value);
  return readThreadPreviewState(threadRef);
};

const runOperation = async (
  context: PreviewAutomationRequestContext,
  state: ThreadPreviewState,
): Promise<unknown> => {
  const { operation } = context.request;
  switch (operation) {
    case "status":
      return await currentStatus(context.threadRef, context.tabId);
    case "open":
      return await openPreviewTab(context, state);
    case "navigate":
      return await navigatePreviewTab(context);
    case "resize":
      return await resizePreviewTab(context);
    case "setColorScheme":
      return await setPreviewColorScheme(context);
    case "snapshot":
    case "click":
    case "type":
    case "press":
    case "scroll":
    case "evaluate":
    case "waitFor":
      return await runPageAction(context, operation);
    case "recordingStart":
      return await startTabRecording(context);
    case "recordingStop":
      return await stopTabRecording(context);
  }
};

export const runPreviewAutomationRequest = async (
  commands: PreviewAutomationCommands,
  environmentId: EnvironmentId,
  request: PreviewAutomationRequest,
): Promise<unknown> => {
  const threadRef: ScopedThreadRef = {
    environmentId,
    threadId: request.threadId,
  };
  const context: PreviewAutomationRequestContext = {
    ...commands,
    environmentId,
    request,
    threadRef,
    tabId: request.tabId ?? null,
  };
  // Automation reads guests that are parked offscreen, and a parked guest
  // is asleep unless something holds it awake. Taken for the whole request
  // because the target tab is only resolved several branches in, and
  // released in `finally` so a failed operation cannot leave one running.
  const releaseLiveGuests = holdPreviewAutomation(threadRef);
  try {
    const state = await readSyncedPreviewState(context);
    context.tabId = request.tabId ?? state.snapshot?.tabId ?? null;
    return await runOperation(context, state);
  } catch (cause) {
    throw PreviewAutomationOperationError.fromCause({
      requestId: request.requestId,
      operation: request.operation,
      environmentId,
      threadId: request.threadId,
      tabId: context.tabId,
      cause,
    });
  } finally {
    releaseLiveGuests();
  }
};
