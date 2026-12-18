"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { cn } from "~/lib/utils";

/**
 * prox's toggle: a flat 26×14 track with a square 10 px thumb. Off, the
 * thumb is muted on a hairline-grey track; on, the track fills with the
 * accent and the thumb turns background-coloured.
 */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "relative inline-flex h-[14px] w-[26px] shrink-0 cursor-pointer items-center rounded-[2px] p-[2px] outline-none transition-colors duration-200 ease-out motion-reduce:transition-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-primary data-checked:bg-primary data-unchecked:bg-border data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      data-slot="switch"
      {...props}
    >
      <SwitchPrimitive.Thumb
        className="pointer-events-none block size-[10px] rounded-[1px] transition-transform duration-200 ease-out motion-reduce:transition-none data-checked:translate-x-[12px] data-checked:bg-background data-unchecked:bg-muted-foreground"
        data-slot="switch-thumb"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
