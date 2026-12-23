/** Switches the sidebar to another computer: its projects, chats and pins. */
import { scopeProjectRef } from "@loop/runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { ChevronsUpDownIcon, LaptopIcon, ServerIcon, Settings2Icon } from "lucide-react";

import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useMachines } from "../../loop/machines";
import { useProjects } from "../../state/entities";
import { MachineDot } from "../machines/MachineDot";
import { sameProjectFolder } from "../machines/runOn.logic";
import { Menu, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SidebarMenuButton } from "../ui/sidebar";
import type { ComputerOption } from "./computerScope";
import { useComputerScope, useScopeFollowsRoute } from "./useComputerScope";

/** Moves to a computer, staying in the same project where it has it. */
function useSwitchComputer(folder: string | null) {
  const { setScope } = useComputerScope();
  const projects = useProjects();
  const startNewThread = useNewThreadHandler();
  const navigate = useNavigate();
  return ({ environmentId }: ComputerOption) => {
    setScope(environmentId);
    const there = projects.filter((project) => project.environmentId === environmentId);
    const same = folder && sameProjectFolder(folder, there.map(({ workspaceRoot }) => workspaceRoot));
    const project = there.find(({ workspaceRoot }) => workspaceRoot === same);
    // The landing page starts a chat in the computer's latest project.
    if (project) void startNewThread(scopeProjectRef(environmentId, project.id));
    else void navigate({ to: "/" });
  };
}

function ComputerLabel({ computer, online }: { computer: ComputerOption; online: boolean }) {
  const Icon = computer.isThisComputer ? LaptopIcon : ServerIcon;
  return (
    <>
      <Icon aria-hidden className="size-4 shrink-0 opacity-70" />
      <span className="min-w-0 flex-1 truncate">{computer.label}</span>
      {computer.isThisComputer ? null : <MachineDot online={online} />}
    </>
  );
}

/** Nothing until a second computer is added. `folder`: the project the sidebar is in. */
export function ComputerPicker({ folder = null }: { folder?: string | null }) {
  useScopeFollowsRoute();
  const { computers, scope } = useComputerScope();
  const machines = useMachines();
  const switchTo = useSwitchComputer(folder);
  const navigate = useNavigate();
  const current = computers.find((computer) => computer.environmentId === scope);
  if (!current || computers.length < 2) return null;
  const isOnline = ({ environmentId }: ComputerOption) =>
    (machines.find(({ id }) => id === environmentId)?.state ?? "online") === "online";
  return (
    <Menu>
      <MenuTrigger
        render={
          <SidebarMenuButton
            aria-label={`Computer: ${current.label}`}
            className="min-w-0 font-medium focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
          />
        }
      >
        <ComputerLabel computer={current} online={isOnline(current)} />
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
                <ComputerLabel computer={computer} online={isOnline(computer)} />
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
