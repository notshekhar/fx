/** In a title bar with the sidebar closed: which machine this is, when it isn't this one. */
import { useCurrentMachineId } from "../../loop/currentMachine";
import { useMachine } from "../../loop/machines";
import { useSidebar } from "../ui/sidebar";
import { MachineDot } from "./MachineDot";
import { MachineIcon } from "./MachineIcon";

export function MachineBadge() {
  const machine = useMachine(useCurrentMachineId());
  const { isMobile, open } = useSidebar();
  if (!machine || (open && !isMobile)) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs" title={`oren is showing ${machine.name}`}>
      <MachineIcon isThisMachine={false} className="size-3.5" />
      <span className="max-w-32 truncate">{machine.name}</span>
      <MachineDot online={machine.state === "online"} />
    </span>
  );
}
