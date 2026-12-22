import { fromInstanceId } from "~/loop/handlers/ids";
import { cn } from "~/lib/utils";
import { ComposerUsageMeter } from "../ComposerUsageMeter";
import { ComposerFooterControls } from "./ComposerFooterControls";
import { ComposerFooterPrimaryActions } from "./ComposerFooterPrimaryActions";
import type { ComposerPartsProps } from "./composerParts";

/**
 * Delta's footer: the run context (project, branch, shells) on the left; on
 * the right everything about the AI — context used, mode, effort, model — and
 * the send key, last.
 */
export function ComposerFooter({ composer }: ComposerPartsProps) {
  const { props, draft, model, status, footerLayout } = composer;
  return (
    <div
      data-chat-composer-footer="true"
      data-chat-composer-footer-compact={footerLayout.isComposerFooterCompact ? "true" : "false"}
      className={cn(
        "group/footer flex h-11 min-w-0 flex-nowrap items-center gap-1.5 overflow-visible bg-background px-3 pb-1 text-muted-foreground",
        composer.showMobilePendingAnswerActions && "hidden sm:flex",
      )}
    >
      {/* Run context (project, branch, shells), portalled in by the route. */}
      <div ref={props.onToolbarSlotChange} className="flex min-w-0 shrink items-center gap-1" />
      <div className="flex-1" />
      <ComposerFooterControls composer={composer} />
      <div className="flex shrink-0 items-center gap-1">
        {model.noProviderAvailable ? null : (
          <ComposerUsageMeter agentId={fromInstanceId(model.selectedInstanceId)} />
        )}
        <ComposerFooterPrimaryActions
          compact={footerLayout.isComposerPrimaryActionsCompact}
          pendingAction={status.pendingPrimaryAction}
          isRunning={props.phase === "running"}
          showPlanFollowUpPrompt={
            props.pendingUserInputs.length === 0 && props.showPlanFollowUpPrompt
          }
          promptHasText={draft.prompt.trim().length > 0}
          isSendBusy={props.isSendBusy}
          sendDisabledReason={props.sendDisabledReason}
          isConnecting={props.isConnecting}
          isEnvironmentUnavailable={status.isEnvironmentUnavailable}
          isPreparingWorktree={props.isPreparingWorktree}
          hasSendableContent={status.composerSendState.hasSendableContent}
          preserveComposerFocusOnPointerDown={composer.mobile.isMobileViewport}
          onPreviousPendingQuestion={props.onPreviousActivePendingUserInputQuestion}
          onInterrupt={composer.onInterruptPrimaryAction}
          onImplementPlanInNewThread={composer.onImplementPlanInNewThreadPrimaryAction}
        />
      </div>
    </div>
  );
}
