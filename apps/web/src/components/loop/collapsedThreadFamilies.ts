/**
 * Which parents in the sidebar have their child threads folded away.
 *
 * Children show by default — a subthread you never asked to hide is work you
 * want to see. Folding one is a deliberate choice, so it is kept across
 * launches (localStorage) and shared by every sidebar style.
 */
import { useSyncExternalStore } from "react";

const KEY = "oren.sidebar.collapsedThreadFamilies";
let collapsed: ReadonlySet<string> = read();
const listeners = new Set<() => void>();

function read(): ReadonlySet<string> {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(value) ? value.map(String) : []);
  } catch {
    return new Set();
  }
}

function commit(next: ReadonlySet<string>): void {
  collapsed = next;
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]));
  } catch {
    // Storage full or unavailable: the fold still holds this session.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A parent row's key: its machine and its thread. */
export function threadFamilyKey(row: { readonly environmentId: string; readonly id: string }): string {
  return `${row.environmentId}:${row.id}`;
}

export function toggleThreadFamily(key: string): void {
  const next = new Set(collapsed);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  commit(next);
}

/** Shows this parent's children, if they were folded away. */
export function expandThreadFamily(key: string): void {
  if (!collapsed.has(key)) return;
  const next = new Set(collapsed);
  next.delete(key);
  commit(next);
}

/** Whether this parent's children are folded away. */
export function useThreadFamilyCollapsed(key: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => collapsed.has(key),
    () => false,
  );
}
