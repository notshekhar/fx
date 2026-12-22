import { scopedThreadKey } from "@loop/runtime/environment";
import { useMemo } from "react";
import { useParams } from "@tanstack/react-router";
import { resolveActiveThreadRouteRef, resolveThreadRouteTarget } from "../../threadRoutes";
import { useComposerDraftStore } from "../../composerDraftStore";

/** The thread or draft the app is showing. */
export function useSidebarRoute() {
  const routeTarget = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params),
  });
  const routeDraftThread = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getDraftSession(routeTarget.draftId) : null,
  );
  const routeThreadRef = useMemo(
    () => resolveActiveThreadRouteRef(routeTarget, routeDraftThread),
    [routeDraftThread, routeTarget],
  );
  const routeThreadKey = routeThreadRef ? scopedThreadKey(routeThreadRef) : null;
  return { routeTarget, routeThreadKey };
}
