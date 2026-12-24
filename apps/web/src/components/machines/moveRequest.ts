/** "Move to…" in a thread's right-click menu: what it offers, and the thread it was picked for. */
import type { ContextMenuItem, EnvironmentId, ThreadId } from "@loop/contracts";
import { create } from "zustand";

import { loopSessionIdFor } from "../../loop/handlers/dispatch";
import type { MachineOption } from "./machineOptions";

export interface MovableThread {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly sessionId: string;
  /** The project it works in; null when that isn't known. */
  readonly cwd: string | null;
}

export interface MoveRequest {
  readonly thread: MovableThread;
  readonly to: MachineOption;
}

const ID_PREFIX = "move:";

/** The menu's item, or none when there is nowhere else to go. */
export function moveMenuItems(
  machines: readonly MachineOption[],
  { environmentId, working }: { environmentId: EnvironmentId; working: boolean },
): ContextMenuItem<string>[] {
  const from = machines.find((machine) => machine.environmentId === environmentId);
  const others = machines.filter((machine) => machine !== from);
  if (!from || others.length === 0) return [];
  return [
    {
      id: "move",
      label: working ? "Move to… (once it is done)" : "Move to…",
      icon: "move",
      // What an offline machine holds can be read here, but not taken from it.
      disabled: working || !from.online,
      children: others.map((machine) => ({
        id: `${ID_PREFIX}${machine.environmentId}`,
        label: machine.online ? machine.label : `${machine.label} (offline)`,
        disabled: !machine.online,
      })),
    },
  ];
}

/** The machine behind a picked item of that menu. */
export function pickedMoveTarget(machines: readonly MachineOption[], pickedId: string | null): MachineOption | null {
  return machines.find((machine) => `${ID_PREFIX}${machine.environmentId}` === pickedId) ?? null;
}

/** What MoveThreadDialog carries out. A thread's menu can be gone before its move is done. */
export const useMoveRequest = create<{ readonly request: MoveRequest | null }>(() => ({ request: null }));

export function requestMove(
  thread: { readonly environmentId: EnvironmentId; readonly id: ThreadId },
  cwd: string | null,
  to: MachineOption,
): void {
  const { environmentId, id } = thread;
  useMoveRequest.setState({ request: { thread: { environmentId, threadId: id, sessionId: loopSessionIdFor(id), cwd }, to } });
}
