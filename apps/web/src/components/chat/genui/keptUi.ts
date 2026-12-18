/**
 * Each drawn UI's live state, kept outside React. The timeline virtualizes its
 * rows, and the markdown renderer remounts a block's code views whenever the
 * block re-renders (every delta while it streams), so a store held in
 * component state would forget what the person typed or picked. Keeping it
 * here, keyed by where the UI sits in the thread, means it survives both.
 */
import { createStateStore, type StateStore } from "@json-render/core";

import { LRUCache } from "~/lib/lruCache";

export interface KeptUi {
  readonly store: StateStore;
  /** Each top-level state key as the spec last gave it, as JSON — what has already been seeded. */
  readonly seeded: Map<string, string>;
  /** `performance.now()` when its animation first played, so motion resumes rather than restarts. */
  startedAt: number | undefined;
}

type SpecState = Record<string, unknown>;

/** Plenty for one app session; the oldest UIs give their state back first. */
const MAX_KEPT_UIS = 200;
const kept = new LRUCache<KeptUi>(MAX_KEPT_UIS, Number.POSITIVE_INFINITY);

/** One JSON Pointer segment (RFC 6901). */
function pointerSegment(name: string): string {
  return name.replaceAll("~", "~0").replaceAll("/", "~1");
}

/** The UI kept under `key`, created from the spec's state the first time it is drawn. */
export function keptUi(key: string, state: SpecState): KeptUi {
  const found = kept.get(key);
  if (found) return found;
  const ui: KeptUi = {
    store: createStateStore(structuredClone(state)),
    seeded: new Map(Object.entries(state).map(([name, value]) => [name, JSON.stringify(value)])),
    startedAt: undefined,
  };
  kept.set(key, ui, 1);
  return ui;
}

/**
 * Writes the state the spec gained since `ui` was last seeded — new keys, and
 * keys the stream has added to — and leaves every other key as the person
 * left it.
 */
export function seedNewState(ui: KeptUi, state: SpecState): void {
  const updates: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(state)) {
    const json = JSON.stringify(value);
    if (ui.seeded.get(name) === json) continue;
    ui.seeded.set(name, json);
    updates[`/${pointerSegment(name)}`] = structuredClone(value);
  }
  if (Object.keys(updates).length > 0) ui.store.update(updates);
}
