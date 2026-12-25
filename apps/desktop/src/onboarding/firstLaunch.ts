/** Whether oren opens with its story: once, and only for somebody who hasn't used oren yet. */
import type { Store } from "../store/index.js";

const DONE_KEY = "onboarding.done";

export function isFirstLaunch(store: Pick<Store, "settings" | "sessions">): boolean {
  // Whoever has threads was here before there was a story to tell.
  return store.settings.get<boolean>(DONE_KEY) !== true && store.sessions.projects().length === 0;
}

export function noteOnboarded(store: Pick<Store, "settings">): void {
  store.settings.set(DONE_KEY, true);
}
