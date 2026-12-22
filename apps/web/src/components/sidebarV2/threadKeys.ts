import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@loop/runtime/environment";
import type { SidebarThreadSummary } from "../../types";

/** The one key a thread is known by across the lists, the selection and the route. */
export function threadKeyOf(thread: SidebarThreadSummary): string {
  return scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
}

/** The key of the thread's project, as the project lookup maps use it. */
export function threadProjectKey(thread: SidebarThreadSummary) {
  return `${thread.environmentId}:${thread.projectId}` as const;
}

/** The thread the route shows, when it is in this list. */
export function findOpenThread(
  threads: readonly EnvironmentThreadShell[],
  routeThreadKey: string | null,
): EnvironmentThreadShell | undefined {
  if (routeThreadKey === null) return undefined;
  return threads.find((thread) => threadKeyOf(thread) === routeThreadKey);
}
