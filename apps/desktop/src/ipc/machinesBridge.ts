/** Threads and workspaces on other machines → the renderer, each event with the machine it came from. */
import type { Notification } from "../core/index.js";
import type { WorkspaceEvent } from "../machines/remoteMachine.js";
import { rendererEvent, type Forward, type NotificationTap } from "./coreBridge.js";

/** What the bridge needs of machines (machines/index.ts). */
export interface MachineNews {
  on(event: "notification", listener: (note: Notification & { machineId?: string }) => void): unknown;
  on(event: "workspace", listener: (event: WorkspaceEvent & { machineId: string }) => void): unknown;
}

export function connectMachines(machines: MachineNews, forward: Forward, tap: NotificationTap): void {
  machines.on("notification", ({ machineId, method, params }) => {
    const event = rendererEvent({ method, params });
    if (!event) return;
    if (machineId === undefined) forward("loop:event", event);
    else {
      forward("oren:machine.event", { machineId, event });
      tap({ method, params });
    }
  });
  machines.on("workspace", (event) => forward("oren:machine.workspace", event));
}
