/**
 * Another machine as a `LoopHost`. The desktop app holds the connection and
 * answers from its copies while the machine is offline, so this host never
 * closes; it reports `open` each time the machine comes back, which is when
 * lists and open threads are read again.
 */
import { isMachine, onMachineOnline } from "./machines";
import { defaultLoopHost, LoopTransportError, loopMachines, type LoopHost, type LoopMachinesBridge } from "./transport";
import { createWorkspaceBridges, type WorkspaceBridges } from "./workspaceBridges";

/** One per machine for the window's life: live turns subscribe to a host once. */
const hosts = new Map<string, LoopHost>();

export function machineHost(machineId: string): LoopHost {
  let host = hosts.get(machineId);
  if (!host) {
    host = createMachineHost(machineId);
    hosts.set(machineId, host);
  }
  return host;
}

/** The host an environment's folders are on: another machine's, or this one's. */
export function hostOfEnvironment(environmentId: string | null | undefined): LoopHost {
  return environmentId && isMachine(environmentId) ? machineHost(environmentId) : defaultLoopHost;
}

function createMachineHost(machineId: string): LoopHost {
  const workspace: WorkspaceBridges = createWorkspaceBridges(
    (name, params) => bridgeFor(name).call(machineId, `workspace.${name}`, params ?? {}),
    (channel, listener) =>
      loopMachines()?.onWorkspace((from, on, payload) => {
        if (from === machineId && on === channel) listener(payload);
      }) ?? (() => {}),
  );
  return {
    id: machineId,
    call: async <T>(method: string, params: Record<string, unknown> = {}, cwd?: string) =>
      (await bridgeFor(method).call(machineId, method, cwd === undefined ? params : { cwd, ...params })) as T,
    onEvent: (listener) =>
      loopMachines()?.onEvent((from, event) => {
        if (from === machineId) listener(event);
      }) ?? (() => {}),
    onConnectionChange: (listener) => onMachineOnline((id) => id === machineId && listener("open")),
    filesystem: () => workspace.fs,
    pty: () => workspace.pty,
    git: () => workspace.git,
    shell: () => workspace.shell,
    sourceControl: () => workspace.sourceControl,
  };
}

function bridgeFor(method: string): LoopMachinesBridge {
  const bridge = loopMachines();
  if (!bridge) throw new LoopTransportError(method, "other machines need the desktop app");
  return bridge;
}
