/** Letting the user's other machines run threads here: the switch, the code they type, and who is in. */
import { MonitorSmartphoneIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { machineActions, type MachinesStatus, type PairedDevice, type PairingCode } from "../../loop/machines";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { reportSettingsError } from "../settings/settingsErrors";
import { SettingsRow, SettingsSection } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import { MachineDot } from "./MachineDot";

function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

function CodeRow({ code }: { code: PairingCode | null }) {
  const now = useNow(code !== null);
  const left = code ? Math.max(0, Math.ceil((code.expiresAt - now) / 1000)) : 0;
  const live = code !== null && left > 0;
  return (
    <SettingsRow
      title="Add this machine to another"
      description={
        live
          ? "On the other machine, open Settings → Machines, pick this one and type the code."
          : "Get a code to type on the other machine. It works once, for five minutes."
      }
      status={live ? `Runs out in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : null}
      control={
        live ? (
          <output aria-label="Pairing code" className="select-text font-mono text-2xl tracking-[0.18em] text-foreground tabular-nums">
            {code.code.slice(0, 3)} {code.code.slice(3)}
          </output>
        ) : (
          <Button
            size="xs"
            variant="outline"
            onClick={() => void machineActions.newCode().catch((cause: unknown) => reportSettingsError("Couldn't make a code", cause))}
          >
            Show a code
          </Button>
        )
      }
    />
  );
}

function StayAwakeRow({ on }: { on: boolean }) {
  return (
    <SettingsRow
      title="Stay awake while in use"
      description="While another machine is connected, this one doesn't sleep when its screen locks or turns off. Uses more battery. Closing the lid still puts it to sleep."
      control={
        <Switch
          aria-label="Stay awake while in use"
          checked={on}
          onCheckedChange={(next) =>
            void machineActions.setStayAwake(Boolean(next)).catch((cause: unknown) => reportSettingsError("Couldn't change that", cause))
          }
        />
      }
    />
  );
}

function DeviceRow({ device }: { device: PairedDevice }) {
  return (
    <SettingsRow
      title={
        <span className="flex items-center gap-2">
          {device.name}
          <MachineDot online={device.connected} />
        </span>
      }
      description={device.connected ? "Connected now" : `Last here ${formatRelativeTimeLabel(new Date(device.lastSeenAt).toISOString())}`}
      control={
        <Button
          size="xs"
          variant="ghost"
          onClick={() => void machineActions.removeDevice(device.id).catch((cause: unknown) => reportSettingsError("Couldn't remove it", cause))}
        >
          Remove
        </Button>
      }
    />
  );
}

export function SharingSettings({ status }: { status: MachinesStatus }) {
  const { sharing, stayAwake, code, devices, name } = status;
  return (
    <SettingsSection id="sharing" title="Use this machine from others" icon={<MonitorSmartphoneIcon className="size-4" />}>
      <SettingsRow
        title={`Share ${name}`}
        description="Your other machines can run threads here, with this machine's agents, files and terminals. Only machines you pair can get in."
        control={
          <Switch
            aria-label={`Share ${name}`}
            checked={sharing}
            onCheckedChange={(on) =>
              void machineActions.setSharing(Boolean(on)).catch((cause: unknown) => reportSettingsError("Couldn't change sharing", cause))
            }
          />
        }
      />
      {sharing ? <StayAwakeRow on={stayAwake} /> : null}
      {sharing ? <CodeRow code={code} /> : null}
      {devices.map((device) => (
        <DeviceRow key={device.id} device={device} />
      ))}
    </SettingsSection>
  );
}
