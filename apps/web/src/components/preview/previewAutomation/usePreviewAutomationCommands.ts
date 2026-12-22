import { RegistryContext } from "@effect/atom-react";
import { useContext } from "react";
import { previewEnvironment } from "~/state/preview";
import { useAtomQueryRunner } from "~/state/use-atom-query-runner";
import { useAtomCommand } from "~/state/use-atom-command";

export function usePreviewAutomationCommands() {
  const registry = useContext(RegistryContext);
  const listPreviews = useAtomQueryRunner(previewEnvironment.list, {
    reportFailure: false,
  });
  const open = useAtomCommand(previewEnvironment.open, {
    reportFailure: false,
  });
  const resize = useAtomCommand(previewEnvironment.resize, {
    reportFailure: false,
  });
  return { registry, listPreviews, open, resize };
}

export type PreviewAutomationCommands = ReturnType<typeof usePreviewAutomationCommands>;
