/** The Device panel's device menu: every device, grouped by platform, with a running dot. */
import { ChevronDown, Smartphone } from "lucide-react";

import { cn } from "~/lib/utils";
import type { Device, DevicePlatform } from "~/loop/devices";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";

const PLATFORM_LABELS: Record<DevicePlatform, string> = { ios: "iOS Simulators", android: "Android" };

export function deviceSubtitle(device: Device): string {
  const kind = device.kind === "physical" ? "Physical" : device.kind === "emulator" ? "Emulator" : "Simulator";
  return [device.os, kind].filter(Boolean).join(" · ");
}

function RunningDot(props: { running: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("size-1.5 shrink-0 rounded-full", props.running ? "bg-emerald-500" : "bg-muted-foreground/30")}
    />
  );
}

export function DevicePicker(props: {
  devices: readonly Device[];
  selected: Device | null;
  onSelect: (device: Device) => void;
}) {
  const platforms = (["ios", "android"] as const).filter((platform) =>
    props.devices.some((device) => device.platform === platform),
  );
  return (
    <Menu>
      <MenuTrigger
        className="flex h-7 min-w-0 max-w-64 items-center gap-2 rounded-md px-2 text-xs font-medium text-foreground hover:bg-accent"
        aria-label="Choose a device"
      >
        <Smartphone className="size-3.5 shrink-0 text-muted-foreground" />
        {props.selected ? <RunningDot running={props.selected.state === "booted"} /> : null}
        <span className="truncate">{props.selected?.name ?? "Choose a device"}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </MenuTrigger>
      <MenuPopup align="start" side="bottom" sideOffset={6} className="max-h-96 min-w-64">
        {platforms.map((platform) => (
          <MenuGroup key={platform}>
            <MenuGroupLabel>{PLATFORM_LABELS[platform]}</MenuGroupLabel>
            {props.devices
              .filter((device) => device.platform === platform)
              .map((device) => (
                <MenuItem key={device.id} onClick={() => props.onSelect(device)}>
                  <RunningDot running={device.state === "booted"} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn("truncate", device.id === props.selected?.id && "font-medium")}>{device.name}</span>
                    <span className="truncate text-[11px] text-muted-foreground">{deviceSubtitle(device)}</span>
                  </span>
                </MenuItem>
              ))}
          </MenuGroup>
        ))}
      </MenuPopup>
    </Menu>
  );
}
