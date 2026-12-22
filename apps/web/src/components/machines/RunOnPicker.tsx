/**
 * The machine a thread runs on, at the left end of the composer's footer. A
 * new thread can move to any machine that is online, which changes its folder,
 * branch, agents and models with it; after the first message it is a label.
 */
import type { EnvironmentId } from "@loop/contracts";
import { useNavigate } from "@tanstack/react-router";
import { FolderSearchIcon, LaptopIcon, PlusIcon, ServerIcon } from "lucide-react";
import { useMemo, useState } from "react";

import type { DraftId } from "../../composerDraftStore";
import { useMachines } from "../../loop/machines";
import { useProjects } from "../../state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { ComposerControl, ComposerControlIcon } from "../chat/ComposerControl";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "../ui/menu";
import { MachineDot } from "./MachineDot";
import { MachineFolderDialog } from "./MachineFolderDialog";
import { runOnOptions, sameProjectFolder, type RunOnOption } from "./runOn.logic";
import { projectsOn, reportMoveFailure, useMoveDraft } from "./useMoveDraft";

interface RunOnPickerProps {
  readonly environmentId: EnvironmentId;
  /** Set while the thread can still move: before its first message. */
  readonly draftId: DraftId | null;
  readonly cwd: string | null;
}

function useRunOnOptions(): RunOnOption[] {
  const { environments } = useEnvironments();
  const machines = useMachines();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  return useMemo(() => runOnOptions(environments, machines, primaryEnvironmentId), [environments, machines, primaryEnvironmentId]);
}

const machineIcon = (option: RunOnOption) => (option.isThisMachine ? LaptopIcon : ServerIcon);

export function RunOnPicker({ environmentId, draftId, cwd }: RunOnPickerProps) {
  const options = useRunOnOptions();
  const current = options.find((option) => option.environmentId === environmentId);
  if (!current) return null;
  if (draftId !== null && options.length > 1) {
    return <RunOnMenu current={current} options={options} draftId={draftId} cwd={cwd} />;
  }
  // Where a thread runs needs saying only when that is not here.
  return current.isThisMachine ? null : <RunOnLabel machine={current} />;
}

function RunOnLabel({ machine }: { machine: RunOnOption }) {
  return (
    <span
      className="flex h-6 min-w-0 shrink items-center gap-1.5 px-2 text-muted-foreground/80 text-xs"
      title={machine.online ? `Runs on ${machine.label}` : `${machine.label} is offline`}
    >
      <ServerIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{machine.label}</span>
      <MachineDot online={machine.online} />
    </span>
  );
}

function RunOnMenu({
  current,
  options,
  draftId,
  cwd,
}: {
  current: RunOnOption;
  options: readonly RunOnOption[];
  draftId: DraftId;
  cwd: string | null;
}) {
  const navigate = useNavigate();
  const moveDraft = useMoveDraft(draftId);
  const projects = useProjects();
  const [choosingOn, setChoosingOn] = useState<RunOnOption | null>(null);

  const moveTo = async (option: RunOnOption) => {
    if (option.environmentId === current.environmentId) return;
    try {
      // The sidebar's own too: a project just added has no threads yet.
      const added = projects.filter((project) => project.environmentId === option.environmentId);
      const folders = new Set([...added.map(({ workspaceRoot }) => workspaceRoot), ...(await projectsOn(option)).map(({ cwd }) => cwd)]);
      const same = cwd ? sameProjectFolder(cwd, [...folders]) : null;
      if (same) await moveDraft(option.environmentId, same);
      else setChoosingOn(option);
    } catch (error) {
      reportMoveFailure(error);
    }
  };

  return (
    <>
      <Menu>
        <MenuTrigger render={<ComposerControl type="button" aria-label={`Run on ${current.label}`} className="min-w-0 shrink" />}>
          <ComposerControlIcon icon={machineIcon(current)} />
          <span className="truncate">{current.label}</span>
          {current.isThisMachine ? null : <MachineDot online={current.online} />}
        </MenuTrigger>
        <MenuPopup align="start" side="top" className="w-60">
          <MenuGroup>
            <MenuGroupLabel>Run on</MenuGroupLabel>
            <MenuRadioGroup
              value={current.environmentId}
              onValueChange={(value) => {
                const option = options.find((candidate) => candidate.environmentId === value);
                if (option) void moveTo(option);
              }}
            >
              {options.map((option) => (
                <RunOnRow key={option.environmentId} option={option} />
              ))}
            </MenuRadioGroup>
          </MenuGroup>
          <MenuSeparator />
          {current.isThisMachine ? null : (
            <MenuItem onClick={() => setChoosingOn(current)}>
              <FolderSearchIcon className="size-3.5" />
              Another folder on {current.label}…
            </MenuItem>
          )}
          <MenuItem onClick={() => void navigate({ to: "/settings/machines" })}>
            <PlusIcon className="size-3.5" />
            Add a machine…
          </MenuItem>
        </MenuPopup>
      </Menu>
      <MachineFolderDialog
        machine={choosingOn}
        onClose={() => setChoosingOn(null)}
        onPick={(machine, folder) => {
          setChoosingOn(null);
          void moveDraft(machine.environmentId, folder);
        }}
      />
    </>
  );
}

function RunOnRow({ option }: { option: RunOnOption }) {
  const Icon = machineIcon(option);
  return (
    <MenuRadioItem value={option.environmentId} closeOnClick disabled={!option.online}>
      <span className="flex min-w-0 items-center gap-2">
        <Icon className="size-3.5 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{option.label}</span>
        {option.isThisMachine ? null : option.online ? (
          <MachineDot online />
        ) : (
          <span className="shrink-0 text-muted-foreground text-xs">Offline</span>
        )}
      </span>
    </MenuRadioItem>
  );
}
