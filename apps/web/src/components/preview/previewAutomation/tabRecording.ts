import {
  readActiveBrowserRecordingTargets,
  startBrowserRecording,
  stopBrowserRecording,
} from "~/browser/browserRecording";
import { resolveBrowserRecordingStopTarget } from "~/browser/browserRecordingScope";
import { PreviewAutomationRecordingNotActiveError } from "../previewAutomationErrors";
import { type PreviewAutomationRequestContext, requireReadyTab } from "./requestContext";

export const startTabRecording = async (context: PreviewAutomationRequestContext) => {
  const ready = await requireReadyTab(context);
  const startedAt = await startBrowserRecording(ready.runtimeTabId, context.threadRef, ready.tabId);
  return { tabId: ready.tabId, recording: true, startedAt };
};

export const stopTabRecording = async (context: PreviewAutomationRequestContext) => {
  const { environmentId, request, threadRef } = context;
  const activeRecordings = readActiveBrowserRecordingTargets(threadRef);
  const activeTabIds = new Set(activeRecordings.map((recording) => recording.serverTabId));
  const stopTabId = resolveBrowserRecordingStopTarget(
    activeTabIds,
    context.tabId,
    request.tabIdExplicit ? request.tabId : undefined,
  );
  context.tabId = stopTabId ?? context.tabId;
  const stopRuntimeTabId =
    activeRecordings.find((recording) => recording.serverTabId === stopTabId)?.runtimeTabId ?? null;
  const artifact = stopRuntimeTabId ? await stopBrowserRecording(stopRuntimeTabId) : null;
  if (!artifact || !stopTabId) {
    throw new PreviewAutomationRecordingNotActiveError({
      requestId: request.requestId,
      environmentId,
      threadId: request.threadId,
      tabId: context.tabId,
    });
  }
  return { ...artifact, tabId: stopTabId };
};
