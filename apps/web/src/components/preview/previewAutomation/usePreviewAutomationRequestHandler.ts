import type { EnvironmentId, PreviewAutomationRequest } from "@loop/contracts";
import { useCallback } from "react";
import { runPreviewAutomationRequest } from "./runPreviewAutomationRequest";
import { usePreviewAutomationCommands } from "./usePreviewAutomationCommands";

export function usePreviewAutomationRequestHandler(environmentId: EnvironmentId) {
  const { registry, listPreviews, open, resize } = usePreviewAutomationCommands();
  return useCallback(
    (request: PreviewAutomationRequest): Promise<unknown> =>
      runPreviewAutomationRequest({ registry, listPreviews, open, resize }, environmentId, request),
    [environmentId, listPreviews, open, registry, resize],
  );
}
