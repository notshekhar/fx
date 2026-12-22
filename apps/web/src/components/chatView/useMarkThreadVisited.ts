import { useEffect } from "react";
import { scopedThreadKey, scopeThreadRef } from "@loop/runtime/environment";
import { useUiStateStore } from "../../uiStateStore";
import { seenThroughAt } from "../Sidebar.logic";
import type { ThreadSource } from "./useThreadSource";

/** Marks the thread as seen up to its latest update while it is open. */
export function useMarkThreadVisited({ route }: { route: ThreadSource }) {
  const { routeThreadKey, serverThread } = route;
  const markThreadVisited = useUiStateStore((store) => store.markThreadVisited);
  const activeThreadLastVisitedAt = useUiStateStore(
    (store) => store.threadLastVisitedAtById[routeThreadKey],
  );

  const serverThreadUpdatedAt = serverThread?.updatedAt;
  const serverThreadCompletedAt = serverThread?.latestTurn?.completedAt;
  useEffect(() => {
    if (!serverThread?.id || !serverThreadUpdatedAt) return;
    const seenThrough = seenThroughAt({
      updatedAt: serverThreadUpdatedAt,
      latestTurn: { completedAt: serverThreadCompletedAt ?? null },
    });
    const seenThroughMs = Date.parse(seenThrough);
    if (Number.isNaN(seenThroughMs)) return;
    const lastVisitedAt = activeThreadLastVisitedAt ? Date.parse(activeThreadLastVisitedAt) : NaN;
    if (!Number.isNaN(lastVisitedAt) && lastVisitedAt >= seenThroughMs) return;

    markThreadVisited(
      scopedThreadKey(scopeThreadRef(serverThread.environmentId, serverThread.id)),
      seenThrough,
    );
  }, [
    activeThreadLastVisitedAt,
    markThreadVisited,
    serverThread?.environmentId,
    serverThread?.id,
    serverThreadUpdatedAt,
    serverThreadCompletedAt,
  ]);
}
