/**
 * Snoozing a thread: hidden from the sidebar's active list until a time
 * (t3code's Snooze). It wakes early when something needs the person — a new
 * message, or a turn that failed.
 */
import type { Store } from "../store/index.js";
import type { LiveSessions } from "./live.js";

export function snoozeThread(store: Store, live: LiveSessions, sessionId: string, until: number | null): void {
  if (!store.sessions.get(sessionId)) throw new Error(`Unknown sessionId: ${sessionId}`);
  store.sessions.setSnoozed(sessionId, until);
  live.status(sessionId, "updated");
}

/** Wakes a snoozed thread; nothing for one that isn't. */
export function wakeThread(store: Store, live: LiveSessions, sessionId: string): void {
  if (store.sessions.get(sessionId)?.snoozedUntil == null) return;
  snoozeThread(store, live, sessionId, null);
}
