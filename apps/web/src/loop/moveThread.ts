/** Moving threads, and the files they name, between machines (apps/desktop/src/machines/moveThread.ts). */
import { copyFilesToMachine } from "./machineFiles";
import { machineIdOf } from "./machines";
import { loopCall } from "./transport";

export interface MovedThread {
  /** The thread's id there. */
  readonly sessionId: string;
  readonly leftBehind: readonly string[];
  readonly stillThere: boolean;
}

export function moveThread(thread: { sessionId: string; from: string; to: string; cwd: string }): Promise<MovedThread> {
  return loopCall<MovedThread>("machines.moveThread", {
    sessionId: thread.sessionId,
    cwd: thread.cwd,
    from: machineIdOf(thread.from) ?? undefined,
    to: machineIdOf(thread.to) ?? undefined,
  });
}

/** A message not sent yet, for an agent on `environmentId`: files of this computer it names are copied there and named where they landed. */
export async function textForMachine(text: string, environmentId: string): Promise<string> {
  const machineId = machineIdOf(environmentId);
  if (!machineId || !text.includes("/")) return text;
  const paths = await loopCall<readonly string[]>("thread.filesIn", { text });
  if (paths.length === 0) return text;
  const copied = await copyFilesToMachine(machineId, paths);
  // The longest first: one file's path may begin with another's.
  return paths
    .map((path, index) => ({ path, there: copied[index]! }))
    .toSorted((a, b) => b.path.length - a.path.length)
    .reduce((moved, { path, there }) => moved.replaceAll(path, there), text);
}
