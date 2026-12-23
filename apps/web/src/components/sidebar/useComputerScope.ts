/**
 * The computer the sidebar is on, and what it holds.
 *
 * Kept in localStorage, so it survives a restart and every sidebar style, the
 * landing page and the palette agree on it.
 */
import type { EnvironmentId } from "@loop/contracts";
import { useParams } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { useEffect, useMemo } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useProjects, useThreadShells } from "../../state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { computerOptions, resolveComputerScope } from "./computerScope";

const STORAGE_KEY = "loop:sidebar:computer";
const StoredComputer = Schema.NullOr(Schema.String);

export function useComputerScope() {
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const computers = useMemo(
    () => computerOptions({ environments, primaryEnvironmentId }),
    [environments, primaryEnvironmentId],
  );
  const [stored, setScope] = useLocalStorage<string | null, string | null>(STORAGE_KEY, null, StoredComputer);
  return { computers, scope: resolveComputerScope(stored, computers), setScope };
}

/** The machine the open thread or draft is on; null on a page about neither. */
export function useRouteEnvironmentId(): EnvironmentId | null {
  const { environmentId, draftId } = useParams({ strict: false }) as {
    environmentId?: EnvironmentId;
    draftId?: string;
  };
  const draftEnvironmentId = useComposerDraftStore((store) =>
    draftId ? (store.draftThreadsByThreadKey[draftId]?.environmentId ?? null) : null,
  );
  return environmentId ?? draftEnvironmentId;
}

/**
 * Opening a thread on another machine, from a notification or the search, or
 * moving a draft to one, brings the sidebar along. Only the move does: picking
 * another computer while a thread stays open is not undone.
 */
export function useScopeFollowsRoute(): void {
  const { setScope } = useComputerScope();
  const routeEnvironmentId = useRouteEnvironmentId();
  useEffect(() => {
    if (routeEnvironmentId) setScope(routeEnvironmentId);
  }, [routeEnvironmentId, setScope]);
}

/** The projects and threads on the sidebar's computer. */
export function useScopedSidebarEntities() {
  const { scope } = useComputerScope();
  const projects = useProjects();
  const threads = useThreadShells();
  return useMemo(
    () => ({
      projects: projects.filter((project) => project.environmentId === scope),
      threads: threads.filter((thread) => thread.environmentId === scope),
    }),
    [projects, scope, threads],
  );
}
