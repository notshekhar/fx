/**
 * Moves a new thread to a folder on another machine (or back to this one).
 * What is typed stays, with the files it names copied along: only where it
 * will run changes.
 */
import { scopeProjectRef } from "@loop/runtime/environment";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import type { EnvironmentId } from "@loop/contracts";
import { useCallback } from "react";

import { useComposerDraftStore, type DraftId } from "../../composerDraftStore";
import { newProjectId } from "../../lib/utils";
import type { OrenProject } from "../../loop/imports";
import { hostOfEnvironment } from "../../loop/machineHost";
import { textForMachine } from "../../loop/moveThread";
import { useProjects } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { folderName } from "../settings/folderLabel";
import { stackedThreadToast, toastManager } from "../ui/toast";
import type { RunOnOption } from "./runOn.logic";

/** The folders with threads in them on a machine. */
export function projectsOn({ environmentId }: RunOnOption): Promise<readonly OrenProject[]> {
  return hostOfEnvironment(environmentId).call<readonly OrenProject[]>("session.projects");
}

export function useMoveDraft(draftId: DraftId): (environmentId: EnvironmentId, folder: string) => Promise<void> {
  const projects = useProjects();
  const createProject = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const setDraftThreadContext = useComposerDraftStore((store) => store.setDraftThreadContext);
  const setPrompt = useComposerDraftStore((store) => store.setPrompt);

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
      const typed = useComposerDraftStore.getState().getComposerDraft(draftId)?.prompt ?? "";
      const prompt = await textForMachine(typed, environmentId);
      if (prompt !== typed) setPrompt(draftId, prompt);
      // A branch or worktree picked on the last machine means nothing on this one.
      setDraftThreadContext(draftId, {
        projectRef: scopeProjectRef(environmentId, projectId),
        branch: null,
        worktreePath: null,
      });
    },
    [createProject, draftId, projects, setDraftThreadContext, setPrompt],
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
