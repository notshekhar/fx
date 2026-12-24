/** Switches all of oren to another machine: its chats, usage, settings and the rest. */
import { scopeProjectRef } from "@loop/runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { ChevronsUpDownIcon, Settings2Icon } from "lucide-react";

import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { pickMachine } from "../../loop/currentMachine";
import { useProjects } from "../../state/entities";
import { MachineDot } from "../machines/MachineDot";
import { MachineIcon } from "../machines/MachineIcon";
import { sameProjectFolder, type MachineOption } from "../machines/machineOptions";
import { Menu, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SidebarMenuButton } from "../ui/sidebar";
import { useAsksElsewhere } from "./useAsksElsewhere";
import { useComputerScope, useRouteEnvironmentId } from "./useComputerScope";

/** Goes to a machine, staying on the same page, or from a chat in the same project where the machine has it. */
function useSwitchComputer(folder: string | null) {
  const projects = useProjects();
  const startNewThread = useNewThreadHandler();
  const navigate = useNavigate();
  const inChat = useRouteEnvironmentId() !== null;
  return ({ environmentId }: MachineOption) => {
    pickMachine(environmentId);
    if (!inChat) return;
    const there = projects.filter((project) => project.environmentId === environmentId);
    const same = folder && sameProjectFolder(folder, there.map(({ workspaceRoot }) => workspaceRoot));
    const project = there.find(({ workspaceRoot }) => workspaceRoot === same);
    // The landing page starts a chat in the machine's latest project.
    if (project) void startNewThread(scopeProjectRef(environmentId, project.id));
    else void navigate({ to: "/" });
  };
}

function AsksBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      aria-label={`${count} ${count === 1 ? "chat needs" : "chats need"} you`}
      className="min-w-4 shrink-0 rounded-full bg-amber-500/15 px-1 text-center font-medium text-[10.5px] text-amber-600 leading-4 tabular-nums dark:text-amber-400"
      role="img"
    >
      {count}
    </span>
  );
}

function ComputerLabel({ computer, asks }: { computer: MachineOption; asks: number }) {
  return (
    <>
      <MachineIcon isThisMachine={computer.isThisMachine} className="size-4 opacity-70" />
      <span className="min-w-0 flex-1 truncate">{computer.label}</span>
      <AsksBadge count={asks} />
      {computer.isThisMachine ? null : <MachineDot online={computer.online} />}
    </>
  );
}

/** Nothing until a second machine is added. `folder`: the project the sidebar is in. */
export function ComputerPicker({ folder = null }: { folder?: string | null }) {
  const { computers, current } = useComputerScope();
  if (!current || computers.length < 2) return null;
  return <ComputerMenu computers={computers} current={current} folder={folder} />;
}

function ComputerMenu({ computers, current, folder }: { computers: readonly MachineOption[]; current: MachineOption; folder: string | null }) {
  const asks = useAsksElsewhere(current.environmentId);
  const switchTo = useSwitchComputer(folder);
  const navigate = useNavigate();
  const asksElsewhere = [...asks.values()].reduce((sum, count) => sum + count, 0);
  return (
    <Menu>
      <MenuTrigger
        render={
          <SidebarMenuButton
            aria-label={`Machine: ${current.label}`}
            className="min-w-0 font-medium focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
          />
        }
      >
        <ComputerLabel computer={current} asks={asksElsewhere} />
        <ChevronsUpDownIcon aria-hidden className="size-3.5 shrink-0 text-sidebar-muted-foreground/80" />
      </MenuTrigger>
      <MenuPopup align="start" className="w-(--anchor-width) min-w-52">
        <MenuRadioGroup
          value={current.environmentId}
          onValueChange={(value) => {
            const next = computers.find((computer) => computer.environmentId === value);
            if (next && next !== current) switchTo(next);
          }}
        >
          {computers.map((computer) => (
            <MenuRadioItem key={computer.environmentId} value={computer.environmentId} closeOnClick>
              <span className="flex min-w-0 items-center gap-2">
                <ComputerLabel computer={computer} asks={asks.get(computer.environmentId) ?? 0} />
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem onClick={() => void navigate({ to: "/settings/machines" })}>
          <Settings2Icon className="size-3.5" />
          Manage machines…
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
