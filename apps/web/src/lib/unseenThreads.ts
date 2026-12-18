/**
 * Threads whose turn finished while you weren't looking: the sidebar marks
 * them until you open them, the way Delta does.
 *
 * "Looking" means the window is focused and the thread is the one open. A turn
 * you stopped yourself is not news. Kept across launches (localStorage).
 */
import { useSyncExternalStore } from "react";

import { loopSessionIdFor } from "../loop/handlers/dispatch";
import { onLoopEvent } from "../loop/transport";

const KEY = "fx.unseenThreads";
let unseen: ReadonlySet<string> = read();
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
  unseen = next;
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]));
  } catch {
    // Storage full or unavailable: the mark still shows this session.
  }
  for (const listener of listeners) listener();
}

/** The loop session of the thread on screen, from the route (`#/<env>/<threadId>`). */
function openSessionId(): string | null {
  const path = window.location.hash.replace(/^#/, "") || window.location.pathname;
  const [, environment, threadId] = path.split("/");
  if (!environment || !threadId || environment === "settings") return null;
  return loopSessionIdFor(decodeURIComponent(threadId));
}

function looking(sessionId: string): boolean {
  return document.hasFocus() && openSessionId() === sessionId;
}

function markSeen(): void {
  const sessionId = document.hasFocus() ? openSessionId() : null;
  if (!sessionId || !unseen.has(sessionId)) return;
  const next = new Set(unseen);
  next.delete(sessionId);
  commit(next);
}

let installed = false;
export function installUnseenThreads(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  onLoopEvent((event) => {
    const part = event.part as { type?: unknown; data?: unknown } | null;
    if (part?.type !== "session-status") return;
    const status = part.data as { change?: unknown; running?: unknown; outcome?: unknown } | undefined;
    if (status?.change !== "running") return;
    if (status.running === true) return;
    if (status.outcome === undefined || status.outcome === "cancelled") return;
    if (looking(event.sessionId) || unseen.has(event.sessionId)) return;
    commit(new Set([...unseen, event.sessionId]));
  });
  window.addEventListener("hashchange", markSeen);
  window.addEventListener("popstate", markSeen);
  window.addEventListener("focus", markSeen);
  // Route changes that don't fire either event (pushState from the router).
  setInterval(markSeen, 1000);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useThreadUnseen(sessionId: string): boolean {
  return useSyncExternalStore(subscribe, () => unseen.has(sessionId), () => false);
}
