/** What the Connected machines page lists: a machine's own threads, by project. */
import { threadTitle } from "../../loop/handlers/shell";
import type { MachineThread } from "../../loop/machines";

export interface ThreadGroup {
  readonly cwd: string;
  readonly threads: readonly MachineThread[];
}

/** Top-level threads only: importing one brings the conversation, and its children are their own. */
export function threadGroups(threads: readonly MachineThread[], query: string): ThreadGroup[] {
  const needle = query.trim().toLowerCase();
  const groups = new Map<string, MachineThread[]>();
  for (const thread of threads.toSorted((a, b) => b.mtime - a.mtime)) {
    if (thread.parentId || thread.btw) continue;
    if (needle && !threadTitle(thread).toLowerCase().includes(needle) && !thread.cwd.toLowerCase().includes(needle)) continue;
    const group = groups.get(thread.cwd);
    if (group) group.push(thread);
    else groups.set(thread.cwd, [thread]);
  }
  return [...groups].map(([cwd, own]) => ({ cwd, threads: own }));
}
