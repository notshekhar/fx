/**
 * Gives each machine its own copy of a stored zustand state: it is put away
 * when oren goes to another machine, and there again on the way back. For what
 * refers to things on a machine, such as its database connections.
 */
import type { StoreApi } from "zustand";
import { createJSONStorage, type StateStorage } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";
import { currentMachineId, onMachineSwitch } from "./currentMachine";

interface PersistedStore<State, Kept> extends Pick<StoreApi<State>, "getState" | "setState"> {
  readonly persist: { setOptions(options: { name: string }): void; getOptions(): { partialize?: (state: State) => Kept } };
}

/** `persist`'s name and storage for `baseName`; this computer's keeps the plain name. */
export function perMachineStorage<Kept>(baseName: string) {
  const local: StateStorage = resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined);
  return { name: nameOn(baseName, currentMachineId()), storage: createJSONStorage<Kept>(() => local) };
}

const nameOn = (baseName: string, machineId: string | null) => (machineId === null ? baseName : `${baseName}:${machineId}`);

/** Starts switching `store`; `fresh` is what a machine begins with. Returns a read of the states put away. */
export function keepPerMachine<State extends Kept, Kept extends object>(
  store: PersistedStore<State, Kept>,
  { baseName, fresh }: { baseName: string; fresh: Kept },
): () => readonly Kept[] {
  const away = new Map<string | null, Kept>();
  onMachineSwitch((to, from) => {
    away.set(from, store.persist.getOptions().partialize?.(store.getState()) ?? store.getState());
    const kept = away.get(to) ?? storedState<Kept>(nameOn(baseName, to));
    away.delete(to);
    // First the name: what is set next is stored under it.
    store.persist.setOptions({ name: nameOn(baseName, to) });
    store.setState({ ...fresh, ...kept } as unknown as Partial<State>);
  });
  return () => [...away.values()];
}

function storedState<Kept>(name: string): Kept | null {
  const stored = perMachineStorage<Kept>(name).storage?.getItem(name);
  return stored && "state" in stored ? stored.state : null;
}
