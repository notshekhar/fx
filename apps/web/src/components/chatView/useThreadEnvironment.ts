import { useMemo, useCallback } from "react";
import type { EnvironmentId, ServerProvider } from "@loop/contracts";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import type { EnvironmentConnectionPresentation } from "@loop/runtime/connection";
import { useEnvironments, usePrimaryEnvironment } from "../../state/environments";
import { useAtomCommand } from "../../state/use-atom-command";
import { environmentCatalog } from "../../connection/catalog";
import { useMachine } from "../../loop/machines";
import { machineConnection } from "../machines/machineOffline";
import { toastManager, stackedThreadToast } from "../ui/toast";
import type { ActiveThreadState } from "./useActiveThread";

const EMPTY_PROVIDERS: ServerProvider[] = [];
type EnvironmentUnavailableState = {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly connection: EnvironmentConnectionPresentation;
};

/** The machine and server the thread runs on, and whether they can be reached. */
export function useThreadEnvironment({ thread }: { thread: ActiveThreadState }) {
  const { activeThread } = thread;
  const { environments } = useEnvironments();
  const primaryEnvironment = usePrimaryEnvironment();
  const retryEnvironment = useAtomCommand(environmentCatalog.retryNow, { reportFailure: false });
  const environmentById = useMemo(
    () => new Map(environments.map((environment) => [environment.environmentId, environment])),
    [environments],
  );

  const activeEnvironment =
    activeThread == null ? null : (environmentById.get(activeThread.environmentId) ?? null);
  const activeMachine = useMachine(activeThread?.environmentId ?? null);
  const activeEnvironmentConnection = useMemo(
    () => machineConnection(activeMachine) ?? activeEnvironment?.connection ?? null,
    [activeEnvironment?.connection, activeMachine],
  );
  const activeEnvironmentUnavailable =
    activeEnvironmentConnection !== null && activeEnvironmentConnection.phase !== "connected";
  const activeEnvironmentUnavailableLabel = activeEnvironment?.label ?? null;
  const activeEnvironmentUnavailableState = useMemo<EnvironmentUnavailableState | null>(() => {
    if (
      !activeEnvironmentUnavailable ||
      !activeEnvironmentUnavailableLabel ||
      !activeEnvironment ||
      !activeEnvironmentConnection
    ) {
      return null;
    }

    return {
      environmentId: activeEnvironment.environmentId,
      label: activeEnvironmentUnavailableLabel,
      connection: activeEnvironmentConnection,
    };
  }, [
    activeEnvironment,
    activeEnvironmentConnection,
    activeEnvironmentUnavailable,
    activeEnvironmentUnavailableLabel,
  ]);
  const handleReconnectActiveEnvironment = useCallback(
    async (environmentId: EnvironmentId) => {
      const result = await retryEnvironment(environmentId);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Could not reconnect environment",
            description: error instanceof Error ? error.message : "Failed to reconnect.",
          }),
        );
      }
    },
    [retryEnvironment],
  );
  // Once a thread selects an environment, never substitute the primary
  // environment's config while the selected environment is still loading.
  const serverConfig = activeThread
    ? (activeEnvironment?.serverConfig ?? null)
    : (primaryEnvironment?.serverConfig ?? null);
  const providerStatuses = serverConfig?.providers ?? EMPTY_PROVIDERS;

  return {
    environments,
    environmentById,
    activeMachine,
    activeEnvironmentUnavailable,
    activeEnvironmentUnavailableLabel,
    activeEnvironmentUnavailableState,
    handleReconnectActiveEnvironment,
    serverConfig,
    providerStatuses,
  };
}

export type ThreadEnvironmentState = ReturnType<typeof useThreadEnvironment>;
