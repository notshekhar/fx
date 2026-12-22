/**
 * Moves a new thread to a folder on another machine (or back to this one).
 * What is typed stays: only where it will run changes.
 */
import { scopeProjectRef } from "@loop/runtime/environment";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import type { EnvironmentId } from "@loop/contracts";
import { useCallback } from "react";

import { useComposerDraftStore, type DraftId } from "../../composerDraftStore";
import { newProjectId } from "../../lib/utils";
import { listProjects } from "../../loop/imports";
import { listMachineProjects, type MachineProject } from "../../loop/machines";
import { useProjects } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { folderName } from "../settings/folderLabel";
import { stackedThreadToast, toastManager } from "../ui/toast";
import type { RunOnOption } from "./runOn.logic";

/** The folders with threads in them on a machine. */
export function projectsOn({ environmentId, isThisMachine }: RunOnOption): Promise<readonly MachineProject[]> {
  return isThisMachine ? listProjects() : listMachineProjects(environmentId);
}

export function useMoveDraft(draftId: DraftId): (environmentId: EnvironmentId, folder: string) => Promise<void> {
  const projects = useProjects();
  const createProject = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const setDraftThreadContext = useComposerDraftStore((store) => store.setDraftThreadContext);

  return useCallback(
    async (environmentId, folder) => {
      const known = projects.find((project) => project.environmentId === environmentId && project.workspaceRoot === folder);
      const projectId = known?.id ?? newProjectId();
      if (!known) {
        const created = await createProject({
          environmentId,
          input: { projectId, title: folderName(folder), workspaceRoot: folder, createWorkspaceRootIfMissing: false },
        });
        if (created._tag === "Failure") {
          if (!isAtomCommandInterrupted(created)) reportMoveFailure(squashAtomCommandFailure(created));
          return;
        }
      }
      // A branch or worktree picked on the last machine means nothing on this one.
      setDraftThreadContext(draftId, {
        projectRef: scopeProjectRef(environmentId, projectId),
        branch: null,
        worktreePath: null,
      });
    },
    [createProject, draftId, projects, setDraftThreadContext],
  );
}

export function reportMoveFailure(error: unknown): void {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title: "Couldn't switch machine",
      description: error instanceof Error ? error.message : String(error),
    }),
  );
}
