/**
 * Which machines a new thread can run on, and which folder there stands for
 * the one it is in here.
 */
import type { EnvironmentId } from "@loop/contracts";

import type { Machine } from "../../loop/machines";
import { folderName } from "../settings/folderLabel";

export interface RunOnOption {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly isThisMachine: boolean;
  readonly online: boolean;
}

/** This machine first, then the others by name. */
export function runOnOptions(
  environments: readonly { readonly environmentId: EnvironmentId; readonly label: string }[],
  machines: readonly Machine[],
  primaryEnvironmentId: EnvironmentId | null,
): RunOnOption[] {
  const byId = new Map(machines.map((machine) => [machine.id, machine]));
  return environments
    .flatMap(({ environmentId, label }): RunOnOption[] => {
      if (environmentId === primaryEnvironmentId) return [{ environmentId, label, isThisMachine: true, online: true }];
      const machine = byId.get(environmentId);
      return machine ? [{ environmentId, label, isThisMachine: false, online: machine.state === "online" }] : [];
    })
    .toSorted((a, b) => Number(b.isThisMachine) - Number(a.isThisMachine) || a.label.localeCompare(b.label));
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
