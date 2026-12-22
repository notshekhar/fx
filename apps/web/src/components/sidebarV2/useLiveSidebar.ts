import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { type RefObject, useMemo, useRef } from "react";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { threadKeyOf } from "./threadKeys";

/** The list as last rendered, for handlers that run later. */
export interface LiveSidebar {
  // Post-settle navigation validates against the CURRENT route, not the one
  // captured when the settle started: if the user navigated elsewhere while
  // the command was in flight, completing it must not yank them away.
  routeThreadKey: string | null;
  orderedThreadKeys: readonly string[];
  threadByKey: ReadonlyMap<string, EnvironmentThreadShell>;
  settledThreadKeys: ReadonlySet<string>;
  snoozedThreadKeys: ReadonlySet<string>;
  // handleNewThread is inherently unstable (depends on the projects list);
  // reading it here keeps it out of attemptSettle's dependency array.
  handleNewThread: ReturnType<typeof useHandleNewThread>["handleNewThread"];
}

export type LiveSidebarRef = RefObject<LiveSidebar>;

/** The rendered threads in order, by key. */
export function useOrderedThreads(
  activeThreads: readonly EnvironmentThreadShell[],
  visibleSnoozedThreads: readonly EnvironmentThreadShell[],
  renderedSettledThreads: readonly EnvironmentThreadShell[],
) {
  const orderedThreads = useMemo(
    () => [...activeThreads, ...visibleSnoozedThreads, ...renderedSettledThreads],
    [activeThreads, visibleSnoozedThreads, renderedSettledThreads],
  );
  const orderedThreadKeys = useMemo(() => orderedThreads.map(threadKeyOf), [orderedThreads]);
  const threadByKey = useMemo(
    () => new Map(orderedThreads.map((thread) => [threadKeyOf(thread), thread] as const)),
    [orderedThreads],
  );
  return { orderedThreadKeys, threadByKey };
}

/**
 * Rows call back into the handlers without carrying the ordered list, or any
 * per-update Map/Set, as a prop: a fresh identity on each shell event would
 * give every row a fresh callback and defeat row memoization during streaming.
 * The ref keeps the handlers working against the list as rendered at click time.
 */
export function useLiveSidebar(input: {
  routeThreadKey: string | null;
  orderedThreadKeys: readonly string[];
  threadByKey: ReadonlyMap<string, EnvironmentThreadShell>;
  settledThreads: readonly EnvironmentThreadShell[];
  snoozedThreads: readonly EnvironmentThreadShell[];
  handleNewThread: LiveSidebar["handleNewThread"];
}): LiveSidebarRef {
  "use no memo"; // The ref is written during render, so a click never sees an older list.
  const { settledThreads, snoozedThreads } = input;
  const settledThreadKeys = useMemo(
    () => new Set(settledThreads.map(threadKeyOf)),
    [settledThreads],
  );
  const snoozedThreadKeys = useMemo(
    () => new Set(snoozedThreads.map(threadKeyOf)),
    [snoozedThreads],
  );
  const live: LiveSidebar = {
    routeThreadKey: input.routeThreadKey,
    orderedThreadKeys: input.orderedThreadKeys,
    threadByKey: input.threadByKey,
    settledThreadKeys,
    snoozedThreadKeys,
    handleNewThread: input.handleNewThread,
  };
  const liveRef = useRef(live);
  liveRef.current = live;
  return liveRef;
}
