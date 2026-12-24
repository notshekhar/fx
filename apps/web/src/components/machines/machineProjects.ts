/** The folders with threads in them on a machine. */
import type { OrenProject } from "../../loop/imports";
import { hostOfEnvironment } from "../../loop/machineHost";
import type { MachineOption } from "./machineOptions";

export function projectsOn({ environmentId }: MachineOption): Promise<readonly OrenProject[]> {
  return hostOfEnvironment(environmentId).call<readonly OrenProject[]>("session.projects");
}
