import type { EnvironmentId } from "@loop/contracts";
import { useEffect } from "react";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";

/** Tells the environment whether this window has focus, so it can prefer the focused host. */
export function useAutomationFocusReport({
  environmentId,
  automationClientId,
  automationConnectionId,
}: {
  readonly environmentId: EnvironmentId;
  readonly automationClientId: string;
  readonly automationConnectionId: string | null;
}) {
  const focusAutomationHost = useAtomCommand(
    previewEnvironment.focusAutomationHost,
    "preview automation host focus",
  );
  useEffect(() => {
    const report = () => {
      if (!automationConnectionId) return;
      void focusAutomationHost({
        environmentId,
        input: {
          clientId: automationClientId,
          environmentId,
          connectionId: automationConnectionId,
          focused: document.hasFocus(),
        },
      });
    };
    report();
    window.addEventListener("focus", report);
    window.addEventListener("blur", report);
    return () => {
      window.removeEventListener("focus", report);
      window.removeEventListener("blur", report);
    };
  }, [automationClientId, automationConnectionId, environmentId, focusAutomationHost]);
}
