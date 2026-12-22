/**
 * Adding a machine: the user's devices on Tailscale, which of them share an
 * oren, and the six digits the chosen one shows.
 */
import { MonitorIcon, RefreshCwIcon } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { machineActions, type DiscoveredDevice } from "../../loop/machines";
import { reportSettingsError } from "../settings/settingsErrors";
import { SettingsRow } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";

const CODE_LENGTH = 6;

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

function CodeForm({ device, onAdded }: { device: DiscoveredDevice; onAdded: () => void }) {
  const [code, setCode] = useState("");
  const [adding, setAdding] = useState(false);
  const digits = code.replace(/\D/g, "");
  const add = async (event: FormEvent) => {
    event.preventDefault();
    setAdding(true);
    try {
      await machineActions.add(device.host, digits);
      onAdded();
    } catch (cause) {
      setCode("");
      reportSettingsError(`Couldn't add ${device.name}`, cause);
    } finally {
      setAdding(false);
    }
  };
  return (
    <form className="flex items-center gap-2" onSubmit={(event) => void add(event)}>
      <Input
        autoFocus
        aria-label={`Code from ${device.name}`}
        className="w-32 font-mono"
        inputMode="numeric"
        placeholder="000 000"
        size="sm"
        value={code}
        onChange={(event) => setCode(event.currentTarget.value)}
      />
      <Button size="xs" type="submit" disabled={adding || digits.length !== CODE_LENGTH}>
        {adding ? <Spinner className="size-3" /> : null}
        Add
      </Button>
    </form>
  );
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
          <CodeForm device={device} onAdded={onAdded} />
        ) : (
          <Button size="xs" variant="outline" onClick={() => setTyping(true)}>
            Add
          </Button>
        )
      }
    />
  );
}

/** `lockedOut`: hosts of machines already here that no longer let this one in, so they can be added again. */
export function AddMachine({ lockedOut }: { lockedOut: readonly string[] }) {
  const { devices, look } = useDiscovery();
  const others = devices?.filter((device) => !device.added || lockedOut.includes(device.host)) ?? [];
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
