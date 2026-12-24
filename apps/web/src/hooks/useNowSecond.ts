import { useSyncExternalStore } from "react";

/** One clock for everything that counts seconds: however many rows are
    running, they share a timer and re-render together. It ticks only while
    somebody is subscribed. */

const TICK_MS = 1000;

let now = Date.now();
let timerId: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function tick(): void {
  now = Date.now();
  for (const listener of listeners) listener();
}

export function subscribeToSeconds(listener: () => void): () => void {
  if (timerId === null) {
    now = Date.now();
    timerId = setInterval(tick, TICK_MS);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0 || timerId === null) return;
    clearInterval(timerId);
    timerId = null;
  };
}

const noSubscription = () => () => {};
const getNow = () => now;

/** The time, to the second, while `active`; it stands still otherwise. */
export function useNowSecond(active: boolean): number {
  return useSyncExternalStore(active ? subscribeToSeconds : noSubscription, getNow, getNow);
}
