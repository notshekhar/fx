import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { useCallback, useMemo, useRef, useState } from "react";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useEnvironments } from "../../state/environments";
import { useSessionPaging } from "../../loop/useSessionPaging";
import { findOpenThread } from "./threadKeys";

// Settled-tail paging: recent history is the common lookup; the deep tail
// stays behind an explicit Show more.
const SETTLED_TAIL_INITIAL_COUNT = 10;
const SETTLED_TAIL_PAGE_COUNT = 25;

// The settled tail renders in pages: history shouldn't dominate the
// sidebar, and the common lookups are recent. Expansion resets when the
// filter context changes so a scope/search flip never inherits a deep
// page state.
function useSettledPages(
  settledThreads: EnvironmentThreadShell[],
  projectScopeKey: string | null,
  routeThreadKey: string | null,
) {
  "use no memo"; // Compares with the last scope in a ref during render.
  const [settledVisibleCount, setSettledVisibleCount] = useState(SETTLED_TAIL_INITIAL_COUNT);
  const settledResetKey = projectScopeKey ?? "all";
  const lastSettledResetKeyRef = useRef(settledResetKey);
  if (lastSettledResetKeyRef.current !== settledResetKey) {
    lastSettledResetKeyRef.current = settledResetKey;
    setSettledVisibleCount(SETTLED_TAIL_INITIAL_COUNT);
  }
  const visibleSettledThreads = useMemo(() => {
    if (settledThreads.length <= settledVisibleCount) return settledThreads;
    const visible = settledThreads.slice(0, settledVisibleCount);
    // The open thread must never hide under "Show more": navigating into a
    // deep settled thread (search, deep link) pulls its row into the visible
    // tail so the highlight and the un-settle affordance stay reachable.
    const routeThread = findOpenThread(settledThreads.slice(settledVisibleCount), routeThreadKey);
    if (routeThread !== undefined) visible.push(routeThread);
    return visible;
  }, [routeThreadKey, settledThreads, settledVisibleCount]);
  const hiddenSettledCount = settledThreads.length - visibleSettledThreads.length;
  const showMoreSettled = useCallback(
    () => setSettledVisibleCount((count) => count + SETTLED_TAIL_PAGE_COUNT),
    [],
  );
  return { visibleSettledThreads, hiddenSettledCount, showMoreSettled };
}

/** The settled section: its pages, its fold and the sessions still to load. */
export function useSettledTail(input: {
  settledThreads: EnvironmentThreadShell[];
  projectScopeKey: string | null;
  scopedProjectGroup: SidebarProjectSnapshot | null;
  environments: ReturnType<typeof useEnvironments>["environments"];
  routeThreadKey: string | null;
}) {
  const { environments, routeThreadKey, scopedProjectGroup, settledThreads } = input;
  const { hiddenSettledCount, showMoreSettled, visibleSettledThreads } = useSettledPages(
    settledThreads,
    input.projectScopeKey,
    routeThreadKey,
  );
  // Infinite scroll: past the settled tail already loaded, the next page of
  // sessions comes from loop (useSessionPaging).
  const sessionPaging = useSessionPaging({
    environmentIds: environments.map((environment) => environment.environmentId),
    folders:
      scopedProjectGroup?.memberProjectRefs.map((projectRef) => ({
        environmentId: projectRef.environmentId,
        cwd: projectRef.projectId,
      })) ?? null,
  });
  const [settledShelfExpanded, setSettledShelfExpanded] = useState(true);
  const toggleSettledShelf = useCallback(() => setSettledShelfExpanded((value) => !value), []);
  const renderedSettledThreads = useMemo(() => {
    if (settledShelfExpanded) return visibleSettledThreads;
    const routeThread = findOpenThread(visibleSettledThreads, routeThreadKey);
    return routeThread === undefined ? [] : [routeThread];
  }, [routeThreadKey, settledShelfExpanded, visibleSettledThreads]);
  return {
    hiddenSettledCount,
    renderedSettledThreads,
    sessionPaging,
    settledShelfExpanded,
    showMoreSettled,
    toggleSettledShelf,
  };
}
