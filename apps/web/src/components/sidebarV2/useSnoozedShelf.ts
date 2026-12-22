import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { useCallback, useMemo, useState } from "react";
import { findOpenThread } from "./threadKeys";

// The snoozed shelf is collapsed by default: out of the way, never gone.
// Collapsed threads don't render (and so don't participate in jump
// shortcuts or multi-select), matching the settled tail's paging model.
export function useSnoozedShelf(
  snoozedThreads: EnvironmentThreadShell[],
  routeThreadKey: string | null,
) {
  const [snoozedShelfExpanded, setSnoozedShelfExpanded] = useState(false);
  const toggleSnoozedShelf = useCallback(() => setSnoozedShelfExpanded((value) => !value), []);
  const visibleSnoozedThreads = useMemo(() => {
    if (snoozedShelfExpanded) return snoozedThreads;
    // The open thread must never vanish behind the collapsed shelf: a
    // snoozed thread reached by route (deep link, open before snoozing
    // elsewhere) keeps its row — with highlight and wake affordance — same
    // exception the settled tail's "Show more" makes.
    const routeThread = findOpenThread(snoozedThreads, routeThreadKey);
    return routeThread === undefined ? [] : [routeThread];
  }, [routeThreadKey, snoozedShelfExpanded, snoozedThreads]);
  return { snoozedShelfExpanded, toggleSnoozedShelf, visibleSnoozedThreads };
}
