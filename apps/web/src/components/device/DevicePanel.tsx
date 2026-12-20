/**
 * The Device right-panel tab: a live iOS Simulator, Android emulator or
 * Android phone beside the thread. Pick a device, start it, then click, drag
 * and type on its screen; the toolbar has its buttons, rotate, a screenshot
 * and the logs drawer. Closing the tab stops streaming; the device keeps
 * running.
 */
import { LoaderCircle, Play, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  deviceCalls,
  useDeviceFrames,
  useDeviceListing,
  useDeviceSelection,
  type Device,
  type DeviceButton,
  type DeviceListing,
} from "~/loop/devices";

import { DeviceLogs } from "./DeviceLogs";
import { deviceSubtitle } from "./DevicePicker";
import { DeviceScreen } from "./DeviceScreen";
import { DeviceToolbar } from "./DeviceToolbar";

/** How long an error stays under the device before it clears itself. */
const ERROR_SHOWN_MS = 6000;

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure)).replace(/^Error: /, "");

/** The selected device, or the one to fall back on when it is gone: a running one first. */
function pickDevice(listing: DeviceListing | null, selectedId: string | null): Device | null {
  if (!listing) return null;
  return (
    listing.devices.find((device) => device.id === selectedId) ??
    listing.devices.find((device) => device.state === "booted") ??
    listing.devices[0] ??
    null
  );
}

function useTransientError(): [string | null, (message: string | null) => void] {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), ERROR_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [error]);
  return [error, setError];
}

function Centered(props: { children: React.ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">{props.children}</div>;
}

function NoDevices(props: { listing: DeviceListing }) {
  const reasons = Object.entries(props.listing.platforms).flatMap(([platform, status]) =>
    status && !status.available ? [{ platform, reason: status.reason ?? "Unavailable." }] : [],
  );
  return (
    <Centered>
      <Smartphone className="size-6 text-muted-foreground" />
      <div className="text-sm font-medium">No devices found</div>
      <div className="flex max-w-sm flex-col gap-2 text-xs text-muted-foreground">
        {reasons.length > 0 ? (
          reasons.map(({ platform, reason }) => (
            <p key={platform}>
              <span className="font-medium text-foreground/80">{platform === "ios" ? "iOS" : "Android"}:</span> {reason}
            </p>
          ))
        ) : (
          <p>Create a simulator in Xcode or an emulator in Android Studio, or plug in a phone with USB debugging on.</p>
        )}
      </div>
    </Centered>
  );
}

type Phase = "starting" | "stopping" | null;

const PHASE_LABELS = { starting: "Starting…", stopping: "Shutting down…" } as const;

function StartDevice(props: { device: Device; phase: Phase; onStart: () => void }) {
  return (
    <Centered>
      <Smartphone className="size-6 text-muted-foreground" />
      <div>
        <div className="text-sm font-medium">{props.device.name}</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{deviceSubtitle(props.device)}</div>
      </div>
      <Button size="sm" disabled={props.phase !== null} onClick={props.onStart}>
        {props.phase ? <LoaderCircle className="animate-spin" /> : <Play className="fill-current" />}
        {props.phase ? PHASE_LABELS[props.phase] : "Start"}
      </Button>
      {props.phase === "starting" ? <p className="text-xs text-muted-foreground">A first boot can take a minute.</p> : null}
    </Centered>
  );
}

export function DevicePanel() {
  const { listing, error: listError, refresh } = useDeviceListing();
  const selectedId = useDeviceSelection((state) => state.selectedId);
  const select = useDeviceSelection((state) => state.select);
  const device = pickDevice(listing, selectedId);
  const running = device?.state === "booted";
  const [phase, setPhase] = useState<Phase>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [error, setError] = useTransientError();
  const frame = useDeviceFrames(device?.id ?? null, running && phase === null);

  const act = useCallback(
    (action: () => Promise<unknown>) => action().catch((failure: unknown) => setError(messageOf(failure))),
    [setError],
  );
  /** Starting or stopping: the list is re-read before the phase ends, so the old state never flashes back. */
  const lifecycle = useCallback(
    async (next: Exclude<Phase, null>, action: () => Promise<void>) => {
      setPhase(next);
      await act(action);
      await refresh();
      setPhase(null);
    },
    [act, refresh],
  );
  const start = () =>
    device &&
    lifecycle("starting", async () => {
      select((await deviceCalls.boot(device.id)).id);
    });
  const shutdown = () => device && lifecycle("stopping", () => deviceCalls.shutdown(device.id).then(() => undefined));
  const press = (button: DeviceButton) => device && act(() => deviceCalls.button(device.id, button));
  const rotate = () => device && act(() => deviceCalls.rotate(device.id));

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <DeviceToolbar
        devices={listing?.devices ?? []}
        device={device}
        frame={frame}
        busy={phase !== null}
        logsOpen={logsOpen}
        onSelect={(next) => select(next.id)}
        onButton={press}
        onRotate={rotate}
        onToggleLogs={() => setLogsOpen((open) => !open)}
        onShutdown={shutdown}
        onError={(message) => setError(message)}
      />
      {!listing ? (
        <Centered>
          {listError ? (
            <p className="text-xs text-destructive-foreground">{listError}</p>
          ) : (
            <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
          )}
        </Centered>
      ) : !device ? (
        <NoDevices listing={listing} />
      ) : running && phase === null ? (
        <DeviceScreen key={device.id} device={device} frame={frame} onError={(message) => setError(messageOf(message))} />
      ) : (
        <StartDevice device={device} phase={phase} onStart={start} />
      )}
      {error ? (
        <div className="mx-3 mb-2 rounded-md bg-destructive/10 px-3 py-1.5 text-xs text-destructive-foreground">{error}</div>
      ) : null}
      {logsOpen && device && running ? <DeviceLogs deviceId={device.id} onClose={() => setLogsOpen(false)} /> : null}
    </div>
  );
}
