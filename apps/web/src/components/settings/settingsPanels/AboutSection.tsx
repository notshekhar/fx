import { useCallback, useState } from "react";
import type { DesktopUpdateChannel } from "@loop/contracts";
import { APP_VERSION } from "../../../branding";
import {
  canCheckForUpdate,
  getDesktopUpdateButtonTooltip,
  getDesktopUpdateInstallConfirmationMessage,
  isDesktopUpdateButtonDisabled,
  resolveDesktopUpdateButtonAction,
} from "../../desktopUpdate.logic";
import { desktopUpdateBridge } from "../../desktopUpdateBridge";
import { useDesktopUpdateCheck } from "../../useDesktopUpdateCheck";
import { isDesktopShell, isElectron } from "../../../env";
import { useDesktopUpdateState } from "../../../state/desktopUpdate";
import { Button } from "../../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../../ui/select";
import { stackedThreadToast, toastManager } from "../../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { SettingsRow, SettingsSection } from "../settingsLayout";

function AboutVersionTitle() {
  return (
    <span className="inline-flex items-center gap-2">
      <span>Version</span>
      <code className="text-[11px] font-medium text-muted-foreground">{APP_VERSION}</code>
    </span>
  );
}

function showUpdateError(title: string, error: unknown, fallback: string) {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: error instanceof Error ? error.message : fallback,
    }),
  );
}

/** Downloads, installs or checks: whichever the update state is ready for. */
function useUpdateAction(updateState: ReturnType<typeof useDesktopUpdateState>) {
  const { run: runUpdateCheck } = useDesktopUpdateCheck();

  return useCallback(() => {
    // `desktopUpdateBridge`, not `window.desktopBridge`: loop's shell hangs the
    // update surface off `window.loop` (see desktopUpdateBridge.ts for why), so
    // reading the upstream global found nothing and every press of this button
    // did nothing at all, silently — the state it renders from was already
    // coming through the right bridge, so the control looked live.
    const bridge = desktopUpdateBridge;
    if (!bridge) return;

    const action = updateState ? resolveDesktopUpdateButtonAction(updateState) : "none";

    if (action === "download") {
      void bridge
        .downloadUpdate()
        .catch((error: unknown) =>
          showUpdateError("Could not download update", error, "Download failed."),
        );
      return;
    }

    if (action === "install") {
      const confirmed = window.confirm(
        getDesktopUpdateInstallConfirmationMessage(
          updateState ?? { availableVersion: null, downloadedVersion: null },
          navigator.platform,
        ),
      );
      if (!confirmed) return;
      void bridge
        .installUpdate()
        .catch((error: unknown) =>
          showUpdateError("Could not install update", error, "Install failed."),
        );
      return;
    }

    // The shared check, so this row, the sidebar and the palette say the same
    // things. It reports every outcome, including "already up to date" — the
    // old path toasted only failures, so a successful check was silent and
    // looked like a button that did nothing.
    runUpdateCheck();
  }, [runUpdateCheck, updateState]);
}

function describeUpdate(updateState: ReturnType<typeof useDesktopUpdateState>) {
  const action = updateState ? resolveDesktopUpdateButtonAction(updateState) : "none";
  const buttonTooltip = updateState ? getDesktopUpdateButtonTooltip(updateState) : null;
  const buttonDisabled =
    action === "none"
      ? !canCheckForUpdate(updateState)
      : isDesktopUpdateButtonDisabled(updateState);

  const actionLabel: Record<string, string> = { download: "Download", install: "Install" };
  const statusLabel: Record<string, string> = {
    checking: "Checking…",
    downloading: "Downloading…",
    "up-to-date": "Up to Date",
  };
  const buttonLabel =
    actionLabel[action] ?? statusLabel[updateState?.status ?? ""] ?? "Check for Updates";
  const description =
    action === "download" || action === "install"
      ? "Update available."
      : "Current version of the application.";
  return { action, buttonTooltip, buttonDisabled, buttonLabel, description };
}

function VersionRow() {
  const updateState = useDesktopUpdateState();
  const handleButtonClick = useUpdateAction(updateState);
  const { action, buttonTooltip, buttonDisabled, buttonLabel, description } =
    describeUpdate(updateState);

  return (
    <SettingsRow
      title={<AboutVersionTitle />}
      description={description}
      control={
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="xs"
                variant={action === "install" ? "default" : "outline"}
                disabled={buttonDisabled}
                onClick={handleButtonClick}
              >
                {buttonLabel}
              </Button>
            }
          />
          {buttonTooltip ? <TooltipPopup>{buttonTooltip}</TooltipPopup> : null}
        </Tooltip>
      }
    />
  );
}

function UpdateTrackRow() {
  const selectedUpdateChannel = useDesktopUpdateState()?.channel ?? "latest";
  const [isChangingUpdateChannel, setIsChangingUpdateChannel] = useState(false);

  const handleUpdateChannelChange = useCallback(
    (channel: DesktopUpdateChannel) => {
      const bridge = window.desktopBridge;
      if (
        !bridge ||
        typeof bridge.setUpdateChannel !== "function" ||
        channel === selectedUpdateChannel
      ) {
        return;
      }

      setIsChangingUpdateChannel(true);
      void bridge
        .setUpdateChannel(channel)
        .catch((error: unknown) =>
          showUpdateError("Could not change update track", error, "Update track change failed."),
        )
        .finally(() => {
          setIsChangingUpdateChannel(false);
        });
    },
    [selectedUpdateChannel],
  );

  return (
    <SettingsRow
      title="Update track"
      description="Stable follows full releases. Nightly follows the nightly desktop channel and can switch back to stable immediately."
      control={
        <Select
          value={selectedUpdateChannel}
          onValueChange={(value) => {
            handleUpdateChannelChange(value as DesktopUpdateChannel);
          }}
        >
          <SelectTrigger
            className="w-full sm:w-40"
            aria-label="Update track"
            disabled={isChangingUpdateChannel}
          >
            <SelectValue>
              {selectedUpdateChannel === "nightly" ? "Nightly" : "Stable"}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            <SelectItem hideIndicator value="latest">
              Stable
            </SelectItem>
            <SelectItem hideIndicator value="nightly">
              Nightly
            </SelectItem>
          </SelectPopup>
        </Select>
      }
    />
  );
}

function AboutVersionSection() {
  const hasDesktopBridge = typeof window !== "undefined" && Boolean(window.desktopBridge);
  return (
    <>
      <VersionRow />
      {hasDesktopBridge ? <UpdateTrackRow /> : null}
    </>
  );
}

export function AboutSection() {
  return (
    <SettingsSection title="About">
      {/* isDesktopShell too: the version row talks to loop's own update
          bridge, so it belongs in loop's shell, not only upstream's. */}
      {isElectron || isDesktopShell ? (
        <AboutVersionSection />
      ) : (
        <SettingsRow
          title={<AboutVersionTitle />}
          description="Current version of the application."
        />
      )}
    </SettingsSection>
  );
}
