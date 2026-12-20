/**
 * The Device panel's header: the device picker, then the hardware buttons
 * the device has (Back and Recents are Android's), rotate, copy screenshot,
 * logs, and power.
 */
import { ArrowLeft, Camera, Circle, Power, RotateCw, ScrollText, Square } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import type { Device, DeviceButton, DeviceFrame } from "~/loop/devices";

import { DevicePicker } from "./DevicePicker";

function ToolbarButton(props: { label: string; onClick: () => void; disabled?: boolean; active?: boolean; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={props.label}
            disabled={props.disabled}
            className={cn(props.active && "bg-accent text-foreground")}
            onClick={props.onClick}
          />
        }
      >
        {props.children}
      </TooltipTrigger>
      <TooltipPopup side="bottom">{props.label}</TooltipPopup>
    </Tooltip>
  );
}

/** The frame as a PNG on the clipboard: Chromium's clipboard takes only image/png. */
async function copyFrame(frame: DeviceFrame): Promise<void> {
  const bitmap = await createImageBitmap(await (await fetch(frame.dataUrl)).blob());
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (png) await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

export interface DeviceToolbarProps {
  devices: readonly Device[];
  device: Device | null;
  frame: DeviceFrame | null;
  busy: boolean;
  logsOpen: boolean;
  onSelect: (device: Device) => void;
  onButton: (button: DeviceButton) => void;
  onRotate: () => void;
  onToggleLogs: () => void;
  onShutdown: () => void;
  onError: (message: string) => void;
}

export function DeviceToolbar(props: DeviceToolbarProps) {
  const { device } = props;
  const running = device?.state === "booted" && !props.busy;
  const android = device?.platform === "android";
  return (
    <div className="surface-subheader gap-1 px-2">
      <DevicePicker devices={props.devices} selected={device} onSelect={props.onSelect} />
      <span className="flex-1" />
      {running ? (
        <>
          {android ? (
            <ToolbarButton label="Back" onClick={() => props.onButton("back")}>
              <ArrowLeft />
            </ToolbarButton>
          ) : null}
          <ToolbarButton label="Home" onClick={() => props.onButton("home")}>
            <Circle />
          </ToolbarButton>
          {android ? (
            <>
              <ToolbarButton label="Recents" onClick={() => props.onButton("recents")}>
                <Square />
              </ToolbarButton>
              <ToolbarButton label="Rotate" onClick={props.onRotate}>
                <RotateCw />
              </ToolbarButton>
            </>
          ) : null}
          <ToolbarButton
            label="Copy screenshot"
            disabled={!props.frame}
            onClick={() => props.frame && copyFrame(props.frame).catch((error: unknown) => props.onError(String(error)))}
          >
            <Camera />
          </ToolbarButton>
          <ToolbarButton label="Logs" active={props.logsOpen} onClick={props.onToggleLogs}>
            <ScrollText />
          </ToolbarButton>
          {device?.kind !== "physical" ? (
            <ToolbarButton label="Shut down" onClick={props.onShutdown}>
              <Power />
            </ToolbarButton>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
