/** The rows of MachineFileDialog, from what a machine says is in a folder. */
import type { BrowseEntry } from "../../loop/transport";

export interface FileChoice {
  readonly name: string;
  readonly path: string;
  readonly isFolder: boolean;
}

/** The folder a typed path is in, with its last slash, and the start of a name typed after it. */
export function splitTypedPath(typed: string): { folder: string; name: string } {
  const end = typed.lastIndexOf("/") + 1;
  return end === 0 ? { folder: "~/", name: typed } : { folder: typed.slice(0, end), name: typed.slice(end) };
}

/** Folders first, both by name. */
export function fileChoices({ entries, files = [] }: { entries: readonly BrowseEntry[]; files?: readonly BrowseEntry[] }): FileChoice[] {
  const rows = (some: readonly BrowseEntry[], isFolder: boolean) =>
    some.map(({ name, fullPath }) => ({ name, path: fullPath, isFolder })).toSorted((a, b) => a.name.localeCompare(b.name));
  return [...rows(entries, true), ...rows(files, false)];
}
