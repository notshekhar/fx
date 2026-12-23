/** Files on this computer's disk, copied to the machine a thread's agent runs on. */
import { loopCall } from "./transport";

/** Resolves with their paths there. */
export async function copyFilesToMachine(machineId: string, paths: readonly string[]): Promise<readonly string[]> {
  const answer = await loopCall<{ paths: readonly string[] }>("machines.sendFiles", { id: machineId, paths });
  return answer.paths;
}
