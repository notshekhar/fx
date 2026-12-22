import type {
  PreviewAutomationNavigateInput,
  PreviewAutomationSetColorSchemeInput,
  PreviewAutomationSetColorSchemeResult,
  PreviewAutomationStatus,
} from "@loop/contracts";
import { resolveBrowserNavigationTarget } from "~/browser/browserTargetResolver";
import { waitForNavigationReadiness } from "../previewNavigationReadiness";
import { currentStatus } from "./currentStatus";
import { type PreviewAutomationRequestContext, requireReadyTab } from "./requestContext";

export const navigatePreviewTab = async (
  context: PreviewAutomationRequestContext,
): Promise<PreviewAutomationStatus> => {
  const { environmentId, request, threadRef } = context;
  const ready = await requireReadyTab(context);
  const input = request.input as PreviewAutomationNavigateInput;
  const resolution = resolveBrowserNavigationTarget(
    environmentId,
    input.target ?? {
      kind: "url",
      url: input.url!,
    },
  );
  await ready.bridge.navigate(ready.runtimeTabId, resolution.resolvedUrl);
  await waitForNavigationReadiness(
    threadRef,
    request.requestId,
    ready.tabId,
    ready.runtimeTabId,
    request.operation,
    input.readiness ?? "load",
    input.timeoutMs ?? request.timeoutMs,
  );
  return await currentStatus(threadRef, ready.tabId);
};

export const setPreviewColorScheme = async (
  context: PreviewAutomationRequestContext,
): Promise<PreviewAutomationSetColorSchemeResult> => {
  const ready = await requireReadyTab(context);
  const input = context.request.input as PreviewAutomationSetColorSchemeInput;
  await ready.bridge.setColorScheme(ready.runtimeTabId, input.colorScheme);
  return { tabId: ready.tabId, colorScheme: input.colorScheme };
};

type PageAction = "snapshot" | "click" | "type" | "press" | "scroll" | "evaluate" | "waitFor";

/** Runs one action inside the page; its input was already checked against the operation's schema. */
export const runPageAction = async (
  context: PreviewAutomationRequestContext,
  action: PageAction,
): Promise<unknown> => {
  const { input } = context.request;
  const { bridge, runtimeTabId } = await requireReadyTab(context);
  const { automation } = bridge;
  switch (action) {
    case "snapshot":
      return await automation.snapshot(runtimeTabId);
    case "click":
      return await automation.click(runtimeTabId, input as Parameters<typeof automation.click>[1]);
    case "type":
      return await automation.type(runtimeTabId, input as Parameters<typeof automation.type>[1]);
    case "press":
      return await automation.press(runtimeTabId, input as Parameters<typeof automation.press>[1]);
    case "scroll":
      return await automation.scroll(
        runtimeTabId,
        input as Parameters<typeof automation.scroll>[1],
      );
    case "evaluate":
      return await automation.evaluate(
        runtimeTabId,
        input as Parameters<typeof automation.evaluate>[1],
      );
    case "waitFor":
      return await automation.waitFor(
        runtimeTabId,
        input as Parameters<typeof automation.waitFor>[1],
      );
  }
};
