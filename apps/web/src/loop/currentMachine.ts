/**
 * The machine all of oren is showing: this one, or another of the user's.
 * Picked at the top of the sidebar and kept across restarts.
 *
 * Features don't ask for it. `loopCall` and `onLoopEvent` follow it by
 * themselves (transport/route.ts), `MachineView` starts a page over on a
 * switch, and `keepPerMachine` gives a stored state a copy per machine.
 */
import { useSyncExternalStore } from "react";

import { hostOfEnvironment } from "./machineHost";
import { machineIdOf, subscribeMachines, useMachine } from "./machines";
import { type LoopHost, showHost } from "./transport";

const STORAGE_KEY = "loop:sidebar:computer";

function readPicked(): string | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    return typeof stored === "string" ? stored : null;
  } catch {
    return null;
  }
}

/** An environment's id. It may name a machine not heard of yet, or removed since. */
let picked = readPicked();
let current: string | null = null;
const listeners = new Set<() => void>();

function settle(): void {
  current = machineIdOf(picked);
  showHost(current === null ? null : hostOfEnvironment(current));
  for (const listener of listeners) listener();
}
settle();
subscribeMachines(settle);

export function pickMachine(environmentId: string): void {
  if (picked === environmentId) return;
  picked = environmentId;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(environmentId));
  } catch {
    // Without storage the pick lasts as long as the window.
  }
  settle();
}

/** The other machine oren is showing; null for this one. */
export function currentMachineId(): string | null {
  return current;
}

/** Calls `listener` when another machine is picked, or the picked one comes to be known. Returns an unsubscribe. */
export function subscribeCurrentMachine(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Calls `listener` with each machine oren goes to, and the one it was on. */
export function onMachineSwitch(listener: (to: string | null, from: string | null) => void): () => void {
  let from = current;
  return subscribeCurrentMachine(() => {
    if (current === from) return;
    const last = from;
    from = current;
    listener(current, last);
  });
}

export function useCurrentMachineId(): string | null {
  return useSyncExternalStore(subscribeCurrentMachine, currentMachineId, () => null);
}

/** The machine oren is showing, as words for a sentence. */
export function useMachineName(): string {
  return useMachine(useCurrentMachineId())?.name ?? "this computer";
}

/** What was picked, which may not be a machine any more. */
export function usePickedMachine(): string | null {
  return useSyncExternalStore(subscribeCurrentMachine, () => picked, () => null);
}

export function currentHost(): LoopHost {
  return hostOfEnvironment(current);
}
