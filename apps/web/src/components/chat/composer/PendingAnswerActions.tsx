import { ComposerPrimaryActions } from "../ComposerPrimaryActions";
import type { ComposerPartsProps } from "./composerParts";

/** Back, next and submit for the agent's question, sized for a phone's input row. */
export function PendingAnswerActions({ composer }: ComposerPartsProps) {
  const { props, status } = composer;
  return (
    <ComposerPrimaryActions
      compact
      pendingAction={status.pendingPrimaryAction}
      isRunning={false}
      showPlanFollowUpPrompt={false}
      promptHasText={false}
      isSendBusy={props.isSendBusy}
      sendDisabledReason={props.sendDisabledReason}
      isConnecting={props.isConnecting}
      isEnvironmentUnavailable={status.isEnvironmentUnavailable}
      isPreparingWorktree={false}
      hasSendableContent={false}
      preserveComposerFocusOnPointerDown
      onPreviousPendingQuestion={props.onPreviousActivePendingUserInputQuestion}
      onInterrupt={composer.onInterruptPrimaryAction}
      onImplementPlanInNewThread={composer.onImplementPlanInNewThreadPrimaryAction}
    />
  );
}
