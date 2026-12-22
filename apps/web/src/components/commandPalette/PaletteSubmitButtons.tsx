import { canCreateProjectInEnvironment } from "@loop/runtime/operations/projects";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Kbd, KbdGroup } from "../ui/kbd";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { AddProjectTarget } from "./useAddProjectTarget";
import type { CloneProject } from "./useCloneProject";
import type { PaletteSubmitState } from "./submitState";

/** The button inside the input. Its label is the key that does the same thing. */
export function RepositorySubmitButton({
  submit,
  clone,
}: {
  submit: PaletteSubmitState;
  clone: CloneProject;
}) {
  const { canSubmitRemoteProjectFlow, remoteProjectButtonLabel } = submit;
  const { isRemoteProjectPending, submitAddProjectCloneFlow } = clone;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="outline"
            size="xs"
            tabIndex={-1}
            className="absolute inset-e-2.5 top-1/2 gap-1.5 pe-1 ps-2 -translate-y-1/2"
            aria-label={`${remoteProjectButtonLabel ?? "Continue"} (Enter)`}
            disabled={!canSubmitRemoteProjectFlow}
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              void submitAddProjectCloneFlow();
            }}
          />
        }
      >
        <span>{isRemoteProjectPending ? "Working" : remoteProjectButtonLabel}</span>
        <KbdGroup className="pointer-events-none -me-0.5 items-center gap-1">
          <Kbd>Enter</Kbd>
        </KbdGroup>
      </TooltipTrigger>
      <TooltipPopup side="top">{remoteProjectButtonLabel ?? "Continue"} (Enter)</TooltipPopup>
    </Tooltip>
  );
}

export function PathSubmitButton({
  submit,
  target,
  relativePathNeedsActiveProject,
  isRemoteProjectPending,
  onSubmit,
}: {
  submit: PaletteSubmitState;
  target: AddProjectTarget;
  relativePathNeedsActiveProject: boolean;
  isRemoteProjectPending: boolean;
  onSubmit: () => void;
}) {
  const { browseEnvironment } = target;
  const { addShortcutLabel, hasHighlightedBrowseItem, isCloneDestinationStep, submitActionLabel } =
    submit;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="outline"
            size="xs"
            tabIndex={-1}
            className={cn(
              "absolute inset-e-2.5 top-1/2 pe-1 ps-2 -translate-y-1/2",
              hasHighlightedBrowseItem ? "gap-1" : "gap-1.5",
            )}
            aria-label={`${submitActionLabel} (${addShortcutLabel})`}
            disabled={
              !canCreateProjectInEnvironment(browseEnvironment?.connection.phase) ||
              relativePathNeedsActiveProject ||
              (isCloneDestinationStep && isRemoteProjectPending)
            }
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              if (relativePathNeedsActiveProject) {
                return;
              }
              onSubmit();
            }}
          />
        }
      >
        <span>
          {isCloneDestinationStep && isRemoteProjectPending ? "Cloning" : submitActionLabel}
        </span>
        <KbdGroup className="pointer-events-none -me-0.5 items-center gap-1">
          <Kbd>{addShortcutLabel}</Kbd>
        </KbdGroup>
      </TooltipTrigger>
      <TooltipPopup side="top">
        {submitActionLabel} ({addShortcutLabel})
      </TooltipPopup>
    </Tooltip>
  );
}
