/**
 * The user's other machines, as the desktop app reports them
 * (apps/desktop/src/machines): which are paired and online, whether this one
 * shares itself, and the state of the built-in Tailscale.
 */
import { useSyncExternalStore } from "react";

import { loopCall, loopMachines, onLoopEvent } from "./transport";

/** `outdated`: the two machines run versions of oren that can't work together. */
export type MachineState = "connecting" | "online" | "offline" | "refused" | "outdated";

export interface Machine {
  /** Also its environment's id. */
  readonly id: string;
  readonly name: string;
  readonly host: string;
  readonly state: MachineState;
}

export interface TailscaleState {
  readonly state: "off" | "starting" | "needs-login" | "running" | "failed";
  readonly authUrl?: string;
  readonly name?: string;
  readonly account?: string;
  readonly error?: string;
}

export interface PairingCode {
  readonly code: string;
  readonly expiresAt: number;
}

/** A machine allowed to use this one. */
export interface PairedDevice {
  readonly id: string;
  readonly name: string;
  readonly pairedAt: number;
  readonly lastSeenAt: number;
  readonly connected: boolean;
}

export interface MachinesStatus {
  readonly tailscale: TailscaleState;
  readonly sharing: boolean;
  /** Doesn't sleep while another machine is connected. */
  readonly stayAwake: boolean;
  readonly code: PairingCode | null;
  readonly name: string;
  readonly devices: readonly PairedDevice[];
  readonly machines: readonly Machine[];
}

/** Another device on the user's Tailscale, and the oren it shares, if any. */
export interface DiscoveredDevice {
  readonly name: string;
  readonly host: string;
  readonly os: string;
  readonly online: boolean;
  readonly added: boolean;
  readonly machine: { readonly id: string; readonly name: string } | null;
}

const NO_MACHINES: readonly Machine[] = Object.freeze([]);
let status: MachinesStatus | null = null;
let started = false;
const listeners = new Set<() => void>();

function commit(next: MachinesStatus): MachinesStatus {
  status = next;
  for (const listener of listeners) listener();
  return next;
}

/** Only the newest answer counts: reads overlap when several things change at once. */
let reads = 0;
async function read(): Promise<void> {
  const own = ++reads;
  const next = await loopCall<MachinesStatus>("machines.status").catch(() => null);
  if (next && own === reads) commit(next);
}

function start(): void {
  if (started || !loopMachines()) return;
  started = true;
  onLoopEvent((event) => {
    if ((event.part as { type?: unknown } | null)?.type === "machines") void read();
  });
  void read();
}

/** Calls `listener` on every change to `machinesStatus()`. Returns an unsubscribe. */
export function subscribeMachines(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Calls `listener` with a machine's id each time it comes online. Returns an unsubscribe. */
export function onMachineOnline(listener: (machineId: string) => void): () => void {
  const online = () => new Set(status?.machines.filter(({ state }) => state === "online").map(({ id }) => id));
  let was = online();
  return subscribeMachines(() => {
    const now = online();
    const back = [...now].filter((id) => !was.has(id));
    was = now;
    back.forEach(listener);
  });
}

/** Null until first read, and wherever there is no desktop app to connect them. */
export function machinesStatus(): MachinesStatus | null {
  return status;
}

export function useMachinesStatus(): MachinesStatus | null {
  return useSyncExternalStore(subscribeMachines, machinesStatus, () => null);
}

export function useMachines(): readonly Machine[] {
  return useMachinesStatus()?.machines ?? NO_MACHINES;
}

export function isMachine(environmentId: string): boolean {
  return status?.machines.some(({ id }) => id === environmentId) === true;
}

/** The other machine whose files an environment's paths are on; null for this one's. */
export function machineIdOf(environmentId: string | null | undefined): string | null {
  return environmentId && isMachine(environmentId) ? environmentId : null;
}

/** What an environment's machine is called; null for this one. */
export function machineName(environmentId: string): string | null {
  return status?.machines.find(({ id }) => id === environmentId)?.name ?? null;
}

/** The machine an environment is, or null for this one. */
export function useMachine(environmentId: string | null): Machine | null {
  return useMachines().find(({ id }) => id === environmentId) ?? null;
}

const change = (method: string, params: Record<string, unknown> = {}) =>
  loopCall<MachinesStatus>(method, params).then(commit);

export const machineActions = {
  setTailscale: (on: boolean) => change("machines.setTailscale", { on }),
  signOut: () => change("machines.signOut"),
  setSharing: (on: boolean) => change("machines.setSharing", { on }),
  setStayAwake: (on: boolean) => change("machines.setStayAwake", { on }),
  newCode: () => loopCall<PairingCode>("machines.pairingCode"),
  removeDevice: (id: string) => change("machines.removeDevice", { id }),
  discover: () => loopCall<readonly DiscoveredDevice[]>("machines.discover"),
  add: (host: string, code: string) => change("machines.add", { host, code }),
  reconnect: (id: string) => change("machines.reconnect", { id }),
  remove: (id: string) => change("machines.remove", { id }),
} as const;

/** " on studio", for a question about something on another machine; nothing for this one's. */
export function onMachine(environmentId: string | null): string {
  const name = environmentId === null ? null : machineName(environmentId);
  return name === null ? "" : ` on ${name}`;
}
