/**
 * Renaming a thread (oren core's `session.rename`), and which sidebar row is
 * being renamed right now — set by the row's right-click menu, read by the
 * row itself, so the menu needn't reach the row through every sidebar.
 *
 * Sent to the default host, like pinning: the title is oren's own.
 */
import { useSyncExternalStore } from "react";

import { notifyThreadChanged } from "./handlers/liveTurn.ts";
import { loopCall } from "./transport.ts";

export async function renameThread(sessionId: string, title: string): Promise<void> {
  await loopCall("session.rename", { sessionId, name: title });
  // Core announces it too; rebuilding now puts the new title on screen at once.
  notifyThreadChanged(sessionId);
}

let renaming: string | null = null;
const listeners = new Set<() => void>();

function setRenaming(threadId: string | null): void {
  renaming = threadId;
  for (const listener of listeners) listener();
}

/** Turns the thread's sidebar row into a title field. */
export function startRenaming(threadId: string): void {
  setRenaming(threadId);
}

export function stopRenaming(): void {
  setRenaming(null);
}

export function useRenaming(threadId: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => renaming === threadId,
  );
}
