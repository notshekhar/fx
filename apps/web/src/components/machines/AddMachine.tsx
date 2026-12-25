/**
 * Adding a machine: the user's devices on Tailscale, and which of them share
 * an oren.
 */
import { MonitorIcon, RefreshCwIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { machineActions, type DiscoveredDevice } from "../../loop/machines";
import { reportSettingsError } from "../settings/settingsErrors";
import { SettingsRow } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { PairingCodeForm } from "./PairingCodeForm";

function useDiscovery() {
  const [devices, setDevices] = useState<readonly DiscoveredDevice[] | null>(null);
  const look = useCallback(async () => {
    setDevices(null);
    try {
      setDevices(await machineActions.discover());
    } catch (cause) {
      setDevices([]);
      reportSettingsError("Couldn't look for machines", cause);
    }
  }, []);
  useEffect(() => void look(), [look]);
  return { devices, look };
}

function howToReach({ machine, online }: DiscoveredDevice): string {
  if (machine) return "Ready to add. Get a code from its Settings → Machines.";
  return online ? "oren isn't shared there. Turn on sharing in its Settings → Machines." : "Offline";
}

function DeviceRow({ device, onAdded }: { device: DiscoveredDevice; onAdded: () => void }) {
  const [typing, setTyping] = useState(false);
  return (
    <SettingsRow
      title={
        <span className="flex items-center gap-2">
          <MonitorIcon className="size-4 text-muted-foreground" />
          {device.machine?.name ?? device.name}
        </span>
      }
      description={typing ? `Type the code ${device.name} shows.` : howToReach(device)}
      control={
        device.machine === null ? null : typing ? (
          <PairingCodeForm machine={device} onPaired={onAdded} />
        ) : (
          <Button size="xs" variant="outline" onClick={() => setTyping(true)}>
            Add
          </Button>
        )
      }
    />
  );
}

export function AddMachine() {
  const { devices, look } = useDiscovery();
  const others = devices?.filter((device) => !device.added) ?? [];
  return (
    <div className="pt-3">
      <div className="flex items-center justify-between px-3 pb-1 sm:px-4">
        <h3 className="text-[13px] font-medium text-muted-foreground">Add a machine</h3>
        <Button size="icon-xs" variant="ghost" aria-label="Look again" disabled={devices === null} onClick={() => void look()}>
          {devices === null ? <Spinner className="size-3" /> : <RefreshCwIcon className="size-3" />}
        </Button>
      </div>
      {devices !== null && others.length === 0 ? (
        <p className="px-3 py-2 text-[13px] text-muted-foreground sm:px-4">
          No other machine on your Tailscale. Open oren on it, then turn on Tailscale and sharing in its Settings → Machines.
        </p>
      ) : null}
      {others.map((device) => (
        <DeviceRow key={device.host} device={device} onAdded={() => void look()} />
      ))}
    </div>
  );
}
