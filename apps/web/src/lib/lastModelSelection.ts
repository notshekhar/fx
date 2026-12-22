/**
 * The agent, model and options the person last picked, anywhere.
 *
 * A new thread starts from these — the same agent, model, effort, mode and
 * fast toggle as the thread they were just in — instead of the project's
 * default. Kept in localStorage: it is a preference of this window's person,
 * not a fact about any thread (those are saved per thread by oren core).
 */
import { useSyncExternalStore } from "react";

import type { ModelSelection } from "~/loop/contracts/orchestration";

const KEY = "oren.lastModelSelection";
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: ModelSelection | null } | null = null;

function read(): ModelSelection | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (cached && cached.raw === raw) return cached.value;
  let value: ModelSelection | null = null;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<ModelSelection>) : null;
    if (parsed && typeof parsed.instanceId === "string" && typeof parsed.model === "string" && parsed.model) {
      value = parsed as ModelSelection;
    }
  } catch {
    value = null;
  }
  cached = { raw, value };
  return value;
}

export function rememberModelSelection(selection: ModelSelection): void {
  const raw = JSON.stringify(selection);
  try {
    if (window.localStorage.getItem(KEY) === raw) return;
    window.localStorage.setItem(KEY, raw);
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useLastModelSelection(): ModelSelection | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
