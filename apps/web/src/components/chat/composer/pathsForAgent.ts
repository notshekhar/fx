/**
 * Dropped, pasted and picked files as paths the thread's agent can open. For
 * an agent on another machine that means copying them there first, with a
 * toast while they travel.
 */
import { baseName } from "~/lib/filePaths";
import { copyFilesToMachine } from "~/loop/machineFiles";
import type { Machine } from "~/loop/machines";
import { stackedThreadToast, toastManager } from "../../ui/toast";

/** Null when they couldn't be copied; the person has been told why. */
export async function pathsForAgent(
  paths: readonly string[],
  machine: Machine | null,
): Promise<readonly string[] | null> {
  if (!machine || paths.length === 0) return paths;
  const what = paths.length === 1 ? baseName(paths[0]!) : `${paths.length} files`;
  const copying = toastManager.add(
    stackedThreadToast({ type: "loading", title: `Copying ${what} to ${machine.name}…`, timeout: 0 }),
  );
  try {
    return await copyFilesToMachine(machine.id, paths);
  } catch (error) {
    reportFileProblem(`Couldn't copy ${what} to ${machine.name}`, error);
    return null;
  } finally {
    toastManager.close(copying);
  }
}

/** A toast, not the thread's error line: a new chat has no such line yet. */
export function reportFileProblem(title: string, cause: unknown): void {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: cause instanceof Error ? cause.message : String(cause),
    }),
  );
}
