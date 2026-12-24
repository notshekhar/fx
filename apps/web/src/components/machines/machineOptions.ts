/** The machines there are to pick from, and which folder on one stands for a folder on another. */
import type { EnvironmentId } from "@loop/contracts";

import type { Machine } from "../../loop/machines";
import { folderName } from "../settings/folderLabel";

export interface MachineOption {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly isThisMachine: boolean;
  readonly online: boolean;
}

/** A machine inside a sentence. */
export const machineInText = ({ isThisMachine, label }: MachineOption) => (isThisMachine ? "this machine" : label);

/** This machine first, then the others by name. */
export function machineOptions(
  environments: readonly { readonly environmentId: EnvironmentId; readonly label: string }[],
  machines: readonly Machine[],
  primaryEnvironmentId: EnvironmentId | null,
): MachineOption[] {
  const byId = new Map(machines.map((machine) => [machine.id, machine]));
  return environments
    .flatMap(({ environmentId, label }): MachineOption[] => {
      if (environmentId === primaryEnvironmentId) return [{ environmentId, label, isThisMachine: true, online: true }];
      const machine = byId.get(environmentId);
      return machine ? [{ environmentId, label, isThisMachine: false, online: machine.state === "online" }] : [];
    })
    .toSorted((a, b) => Number(b.isThisMachine) - Number(a.isThisMachine) || a.label.localeCompare(b.label));
}

/** The machine picked last, or this one when there was none or it is gone. Null before any is known. */
export function resolvePicked(picked: string | null, options: readonly MachineOption[]): MachineOption | null {
  return options.find((option) => option.environmentId === picked) ?? options[0] ?? null;
}

/**
 * The other machine's checkout of the same project: the folder at the same
 * path, else the only one of the same name. Null when that is a guess, and the
 * person picks.
 */
export function sameProjectFolder(cwd: string, folders: readonly string[]): string | null {
  if (folders.includes(cwd)) return cwd;
  const name = folderName(cwd).toLowerCase();
  const sameName = folders.filter((folder) => folderName(folder).toLowerCase() === name);
  return sameName.length === 1 ? sameName[0]! : null;
}

/** Whether what is typed in the folder dialog is a path to browse rather than a name to find. */
export function isTypedPath(text: string): boolean {
  return /^(~|\/|[a-z]:[\\/])/i.test(text.trim());
}
