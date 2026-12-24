/** The machine oren is on (loop/currentMachine.ts), and what the sidebar holds of it. */
import type { EnvironmentId } from "@loop/contracts";
import { useParams } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { pickMachine, usePickedMachine } from "../../loop/currentMachine";
import { useMachines } from "../../loop/machines";
import { useProjects, useThreadShells } from "../../state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { machineOptions, resolvePicked } from "../machines/machineOptions";

export function useComputerScope() {
  const { environments } = useEnvironments();
  const machines = useMachines();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const computers = useMemo(
    () => machineOptions(environments, machines, primaryEnvironmentId),
    [environments, machines, primaryEnvironmentId],
  );
  const current = resolvePicked(usePickedMachine(), computers);
  return { computers, current, scope: current?.environmentId ?? null };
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

/** Opening a thread on another machine, as from a notification, brings all of oren along. */
export function useMachineFollowsRoute(): void {
  const routeEnvironmentId = useRouteEnvironmentId();
  useEffect(() => {
    if (routeEnvironmentId) pickMachine(routeEnvironmentId);
  }, [routeEnvironmentId]);
}

/** The projects and threads on the machine oren is on. */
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
