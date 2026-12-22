import { useState, useMemo } from "react";
import { useAtomValue } from "@effect/atom-react";
import { WifiOffIcon, TriangleAlertIcon } from "lucide-react";
import { connectionStatusTitle } from "@loop/runtime/connection";
import {
  resolveServerConfigVersionMismatch,
  buildVersionMismatchDismissalKey,
  isVersionMismatchDismissed,
  resolveServerSelfUpdateCapability,
  serverUpdateGuidance,
  dismissVersionMismatch,
} from "../../versionSkew";
import { serverEnvironment } from "../../state/server";
import type { ComposerBannerStackItem } from "../chat/ComposerBannerStack";
import { machineBannerItem } from "../machines/machineOffline";
import { Button } from "../ui/button";
import { ServerUpdateProgress, ServerUpdateAction } from "../ServerUpdateAction";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadEnvironmentState } from "./useThreadEnvironment";
import type { ThreadNavigation } from "./useThreadNavigation";

/** Banners about the machine: unreachable, reconnecting, or running another version. */
export function useSystemBanners({
  thread,
  environment,
  navigation,
}: {
  thread: ActiveThreadState;
  environment: ThreadEnvironmentState;
  navigation: ThreadNavigation;
}) {
  const { activeThread } = thread;
  const {
    serverConfig,
    environments,
    environmentById,
    activeEnvironmentUnavailableState,
    activeMachine,
    handleReconnectActiveEnvironment,
  } = environment;
  const { navigate } = navigation;
  const versionMismatch = resolveServerConfigVersionMismatch(serverConfig);
  const versionMismatchDismissKey =
    versionMismatch && activeThread
      ? buildVersionMismatchDismissalKey(activeThread.environmentId, versionMismatch)
      : null;
  const [dismissedVersionMismatchKey, setDismissedVersionMismatchKey] = useState<string | null>(
    null,
  );
  const versionMismatchDismissed =
    versionMismatchDismissKey === dismissedVersionMismatchKey ||
    isVersionMismatchDismissed(versionMismatchDismissKey);
  const showVersionMismatchBanner =
    versionMismatch !== null && versionMismatchDismissKey !== null && !versionMismatchDismissed;
  const hasMultipleRegisteredEnvironments = environments.length > 1;
  const versionMismatchServerLabel =
    hasMultipleRegisteredEnvironments && activeThread
      ? `${environmentById.get(activeThread.environmentId)?.label ?? serverConfig?.environment.label ?? activeThread.environmentId} server`
      : "server";
  const serverUpdateEnvironmentId = activeThread?.environmentId ?? null;
  const versionMismatchSelfUpdate = resolveServerSelfUpdateCapability(serverConfig);
  const serverUpdateState = useAtomValue(
    serverEnvironment.updateStateAtom(serverUpdateEnvironmentId),
  );
  const systemComposerBannerItems = useMemo<ComposerBannerStackItem[]>(() => {
    const items: ComposerBannerStackItem[] = [];
    const updateRunning = serverUpdateState.status === "running";
    const unavailableConnection = activeEnvironmentUnavailableState?.connection ?? null;
    const environmentReconnecting =
      unavailableConnection !== null &&
      (unavailableConnection.phase === "connecting" ||
        unavailableConnection.phase === "reconnecting");
    // Reconnecting to a version-skewed server with no update in flight
    // usually means the server is restarting mid-update and a refresh wiped
    // the in-memory update state. Fold the reconnect and version banners
    // into one calm line instead of stacking "Failed to connect" on
    // "versions differ". A failed update never folds: its error and retry
    // action must stay visible.
    const reconnectingThroughVersionSkew =
      serverUpdateState.status === "idle" && environmentReconnecting && versionMismatch !== null;
    // While an update runs, transient connect blips are expected (the server
    // restarts) and the update banner already shows progress. Hard failure
    // phases still surface so the Reconnect action stays reachable.
    const suppressUnavailableBanner = updateRunning && environmentReconnecting;
    if (activeMachine && activeMachine.state !== "online") {
      items.push(
        machineBannerItem(activeMachine, () => void navigate({ to: "/settings/machines" })),
      );
    } else if (
      activeEnvironmentUnavailableState &&
      unavailableConnection &&
      !suppressUnavailableBanner
    ) {
      if (reconnectingThroughVersionSkew) {
        items.push({
          id: `environment-unavailable:${activeEnvironmentUnavailableState.environmentId}`,
          variant: "default",
          icon: (
            <span
              className="size-1.5 animate-status-pulse rounded-full bg-foreground"
              aria-hidden="true"
            />
          ),
          title: `${unavailableConnection.phase === "connecting" ? "Connecting" : "Reconnecting"} to ${activeEnvironmentUnavailableState.label}`,
          description: "It may be finishing an update. One moment.",
        });
      } else {
        items.push({
          id: `environment-unavailable:${activeEnvironmentUnavailableState.environmentId}`,
          variant: unavailableConnection.phase === "error" ? "error" : "warning",
          icon: <WifiOffIcon />,
          title: `${activeEnvironmentUnavailableState.label}: ${connectionStatusTitle(unavailableConnection)}`,
          description:
            unavailableConnection.error ??
            "Reconnect this environment before sending messages or running actions.",
          actions: (
            <Button
              size="xs"
              disabled={environmentReconnecting}
              onClick={() =>
                void handleReconnectActiveEnvironment(
                  activeEnvironmentUnavailableState.environmentId,
                )
              }
            >
              {environmentReconnecting ? "Reconnecting..." : "Reconnect"}
            </Button>
          ),
        });
      }
    }
    if (
      serverUpdateEnvironmentId &&
      !reconnectingThroughVersionSkew &&
      (serverUpdateState.status !== "idle" ||
        (showVersionMismatchBanner && versionMismatch && versionMismatchDismissKey))
    ) {
      const updateInProgress = serverUpdateState.status === "running";
      const updateFailed = serverUpdateState.status === "failed";
      items.push({
        id: `server-version:${serverUpdateEnvironmentId}`,
        variant: updateFailed ? "error" : updateInProgress ? "default" : "warning",
        icon: updateInProgress ? (
          <span
            className="size-1.5 animate-status-pulse rounded-full bg-foreground"
            aria-hidden="true"
          />
        ) : (
          <TriangleAlertIcon />
        ),
        title:
          updateInProgress || updateFailed
            ? `${updateFailed ? "Could not update" : "Updating"} ${versionMismatchServerLabel}`
            : "Client and server versions differ",
        description:
          updateInProgress || updateFailed ? (
            <ServerUpdateProgress
              fromVersion={serverUpdateState.fromVersion}
              state={serverUpdateState}
            />
          ) : versionMismatch ? (
            <>
              Client {versionMismatch.clientVersion} is connected to {versionMismatchServerLabel}{" "}
              {versionMismatch.serverVersion}.{" "}
              {serverUpdateGuidance(versionMismatchSelfUpdate, versionMismatchServerLabel)}
            </>
          ) : null,
        // The desktop-managed guidance is already the description; the action
        // slot would only repeat it.
        actions:
          updateInProgress ||
          !versionMismatch ||
          versionMismatchSelfUpdate === "desktop-managed" ? undefined : (
            <ServerUpdateAction
              environmentId={serverUpdateEnvironmentId}
              serverLabel={versionMismatchServerLabel}
              selfUpdate={versionMismatchSelfUpdate}
              targetVersion={versionMismatch.clientVersion}
              {...(updateFailed ? { label: "Retry update" } : {})}
            />
          ),
        ...(updateInProgress || updateFailed || !versionMismatchDismissKey
          ? {}
          : {
              dismissLabel: "Dismiss version mismatch warning",
              onDismiss: () => {
                dismissVersionMismatch(versionMismatchDismissKey);
                setDismissedVersionMismatchKey(versionMismatchDismissKey);
              },
            }),
      });
    }
    return items;
  }, [
    activeEnvironmentUnavailableState,
    activeMachine,
    navigate,
    handleReconnectActiveEnvironment,
    setDismissedVersionMismatchKey,
    showVersionMismatchBanner,
    serverUpdateState,
    versionMismatch,
    versionMismatchDismissKey,
    serverUpdateEnvironmentId,
    versionMismatchSelfUpdate,
    versionMismatchServerLabel,
  ]);
  return { systemComposerBannerItems };
}

export type SystemBanners = ReturnType<typeof useSystemBanners>;
