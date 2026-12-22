import { canCreateProjectInEnvironment } from "@loop/runtime/operations/projects";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { useState } from "react";
import { sourceControlEnvironment } from "../../state/sourceControl";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { remoteProjectSourceProvider } from "./addProjectSources";
import { errorMessage, showEnvironmentUnavailable, showPaletteError } from "./paletteErrors";
import type { PaletteView } from "./usePaletteView";
import type { AddProjectTarget } from "./useAddProjectTarget";
import type { PaletteBrowse } from "./usePaletteBrowse";
import type { AddProjectSources } from "./useAddProjectSources";
import { resolveNewProjectPath } from "./projectPath";
import type { AddProject } from "./useAddProject";

type CloneFlow = NonNullable<PaletteView["addProjectCloneFlow"]>;
type ConfirmStep = Extract<CloneFlow, { step: "confirm" }>;

/** Step one: find the repository, then ask where to clone it. */
function useFindRepository({
  view,
  getAddProjectInitialQuery,
}: {
  view: PaletteView;
  getAddProjectInitialQuery: AddProjectSources["getAddProjectInitialQuery"];
}) {
  const { query, jumpToPath, setAddProjectCloneFlow } = view;
  const lookupRepository = useAtomQueryRunner(sourceControlEnvironment.repository, {
    reportFailure: false,
  });
  const [isRemoteProjectLookingUp, setIsRemoteProjectLookingUp] = useState(false);

  async function findRepository({ environmentId, source }: CloneFlow): Promise<void> {
    const rawRepository = query.trim();
    if (rawRepository.length === 0 || isRemoteProjectLookingUp) {
      return;
    }

    const askForDestination = (found: Pick<ConfirmStep, "repository" | "remoteUrl">) => {
      setAddProjectCloneFlow({
        step: "confirm",
        environmentId,
        source,
        repositoryInput: rawRepository,
        ...found,
      });
      jumpToPath(getAddProjectInitialQuery(environmentId));
    };

    const provider = remoteProjectSourceProvider(source);
    if (!provider) {
      askForDestination({ repository: null, remoteUrl: rawRepository });
      return;
    }

    setIsRemoteProjectLookingUp(true);
    const lookupResult = await lookupRepository({
      environmentId,
      input: {
        provider,
        repository: rawRepository,
      },
    });
    setIsRemoteProjectLookingUp(false);
    if (lookupResult._tag === "Failure") {
      if (!isAtomCommandInterrupted(lookupResult)) {
        showPaletteError(
          "Repository lookup failed",
          errorMessage(squashAtomCommandFailure(lookupResult)),
        );
      }
      return;
    }
    const repository = lookupResult.value;
    askForDestination({ repository, remoteUrl: repository.sshUrl });
  }

  return { isRemoteProjectLookingUp, findRepository };
}

/** Step two: clone into the chosen folder and add it as a project. */
function useCloneRepository({
  view,
  target,
  browse,
  handleAddProject,
}: {
  view: PaletteView;
  target: AddProjectTarget;
  browse: PaletteBrowse;
  handleAddProject: AddProject["handleAddProject"];
}) {
  const { query } = view;
  const cloneRepository = useAtomCommand(sourceControlEnvironment.cloneRepository, {
    reportFailure: false,
  });
  const [isRemoteProjectCloning, setIsRemoteProjectCloning] = useState(false);

  async function cloneInto(flow: ConfirmStep, destinationPathInput?: string): Promise<void> {
    const rawDestination = (destinationPathInput ?? query).trim();
    if (rawDestination.length === 0 || isRemoteProjectCloning) {
      return;
    }

    const destinationPath = resolveNewProjectPath({
      path: rawDestination,
      platform: target.browseEnvironmentPlatform,
      currentProjectCwd: browse.currentProjectCwdForBrowse,
      failureTitle: "Clone failed",
    });
    if (destinationPath === null) return;

    setIsRemoteProjectCloning(true);
    const cloneResult = await cloneRepository({
      environmentId: flow.environmentId,
      input: {
        remoteUrl: flow.remoteUrl,
        destinationPath,
      },
    });
    setIsRemoteProjectCloning(false);
    if (cloneResult._tag === "Failure") {
      if (!isAtomCommandInterrupted(cloneResult)) {
        showPaletteError("Clone failed", errorMessage(squashAtomCommandFailure(cloneResult)));
      }
      return;
    }
    await handleAddProject(cloneResult.value.cwd);
  }

  return { isRemoteProjectCloning, cloneInto };
}

/** Cloning a repository into a new project: which one, then where. */
export function useCloneProject({
  view,
  target,
  browse,
  sources,
  handleAddProject,
}: {
  view: PaletteView;
  target: AddProjectTarget;
  browse: PaletteBrowse;
  sources: AddProjectSources;
  handleAddProject: AddProject["handleAddProject"];
}) {
  const { addProjectCloneFlow } = view;
  const { browseEnvironment } = target;
  const { isRemoteProjectLookingUp, findRepository } = useFindRepository({
    view,
    getAddProjectInitialQuery: sources.getAddProjectInitialQuery,
  });
  const { isRemoteProjectCloning, cloneInto } = useCloneRepository({
    view,
    target,
    browse,
    handleAddProject,
  });

  async function submitAddProjectCloneFlow(destinationPathInput?: string): Promise<void> {
    if (!addProjectCloneFlow) {
      return;
    }
    if (!canCreateProjectInEnvironment(browseEnvironment?.connection.phase)) {
      showEnvironmentUnavailable(browseEnvironment);
      return;
    }
    if (addProjectCloneFlow.step === "repository") {
      await findRepository(addProjectCloneFlow);
      return;
    }
    await cloneInto(addProjectCloneFlow, destinationPathInput);
  }

  return {
    isRemoteProjectPending: isRemoteProjectLookingUp || isRemoteProjectCloning,
    submitAddProjectCloneFlow,
  };
}

export type CloneProject = ReturnType<typeof useCloneProject>;
