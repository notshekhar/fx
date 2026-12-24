/** What tabs hold while they are open (a loaded file, a response), by tab id. Kept while the panel is hidden or another tab is up. */
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { openTabIds } from "./workspaceStore";

interface PerTabState<Value> {
  readonly byTab: Readonly<Record<string, Value>>;
}

export interface PerTab<Value> {
  readonly get: (tabId: string) => Value | undefined;
  readonly all: () => Readonly<Record<string, Value>>;
  /** Named as a hook, so the React compiler treats it as one. */
  readonly useTab: (tabId: string) => Value | undefined;
  readonly useAll: () => Readonly<Record<string, Value>>;
  readonly set: (tabId: string, value: Value) => void;
  /** Does nothing for a tab that holds nothing (it was closed). */
  readonly change: (tabId: string, next: (value: Value) => Value) => void;
}

const tidiers: (() => void)[] = [];

/** Forgets what closed tabs held. */
export function forgetClosedTabs(): void {
  for (const tidy of tidiers) tidy();
}

function storedValues<Value>(byTab: Readonly<Record<string, Value>>, toStored: (value: Value) => Value | null): Record<string, Value> {
  return Object.fromEntries(
    Object.entries(byTab).flatMap(([id, value]) => {
      const kept = toStored(value);
      return kept === null ? [] : [[id, kept]];
    }),
  );
}

/** `stored`: keeps through a restart what `toStored` makes of a value, or nothing where that is null. */
export function perTab<Value>(stored?: { readonly name: string; readonly toStored: (value: Value) => Value | null }): PerTab<Value> {
  const start = (): PerTabState<Value> => ({ byTab: {} });
  const store = stored
    ? create<PerTabState<Value>>()(
        persist(start, {
          name: stored.name,
          version: 1,
          partialize: ({ byTab }) => ({ byTab: storedValues(byTab, stored.toStored) }),
        }),
      )
    : create<PerTabState<Value>>()(start);
  tidiers.push(() => {
    const open = new Set(openTabIds());
    const { byTab } = store.getState();
    if (Object.keys(byTab).every((id) => open.has(id))) return;
    store.setState({ byTab: Object.fromEntries(Object.entries(byTab).filter(([id]) => open.has(id))) });
  });
  const set = (tabId: string, value: Value) => store.setState(({ byTab }) => ({ byTab: { ...byTab, [tabId]: value } }));
  return {
    get: (tabId) => store.getState().byTab[tabId],
    all: () => store.getState().byTab,
    useTab: (tabId) => store(({ byTab }) => byTab[tabId]),
    useAll: () => store(({ byTab }) => byTab),
    set,
    change: (tabId, next) => {
      const value = store.getState().byTab[tabId];
      if (value !== undefined) set(tabId, next(value));
    },
  };
}
