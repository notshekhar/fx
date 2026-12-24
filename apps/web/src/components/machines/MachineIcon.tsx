import { LaptopIcon, ServerIcon } from "lucide-react";

import { cn } from "~/lib/utils";

/** This machine, or one reached from it. */
export function MachineIcon({ isThisMachine, className }: { isThisMachine: boolean; className?: string }) {
  const Icon = isThisMachine ? LaptopIcon : ServerIcon;
  return <Icon aria-hidden className={cn("shrink-0", className)} />;
}
