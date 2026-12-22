import { useApprovalResponses, usePendingUserInput } from "../../hooks/usePendingUserInput";
import type { ChatViewCommands } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ComposerHandles } from "./useComposerHandles";
import type { ThreadErrors } from "./useThreadErrors";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadActivity } from "./useThreadActivity";

/** Answers to the approvals and questions the agent is waiting on. */
export function usePendingResponses({
  commands,
  route,
  composer,
  errors,
  thread,
  activity,
}: {
  commands: ChatViewCommands;
  route: ThreadSource;
  composer: ComposerHandles;
  errors: ThreadErrors;
  thread: ActiveThreadState;
  activity: ThreadActivity;
}) {
  const { respondToThreadApproval, respondToThreadUserInput } = commands;
  const { environmentId } = route;
  const { composerRef, promptRef } = composer;
  const { setThreadError } = errors;
  const { activeThreadId } = thread;
  const { activePendingUserInput } = activity;

  const { respondingRequestIds, onRespondToApproval } = useApprovalResponses({
    activeThreadId,
    environmentId,
    respondToThreadApproval,
    setThreadError,
  });
  const {
    activePendingDraftAnswers,
    activePendingQuestionIndex,
    activePendingProgress,
    activePendingResolvedAnswers,
    activePendingIsResponding,
    onSelectActivePendingUserInputOption,
    onChangeActivePendingUserInputCustomAnswer,
    onAdvanceActivePendingUserInput,
    onPreviousActivePendingUserInputQuestion,
  } = usePendingUserInput({
    activePendingUserInput,
    activeThreadId,
    environmentId,
    respondToThreadUserInput,
    setThreadError,
    composerRef,
    promptRef,
  });

  return {
    respondingRequestIds,
    onRespondToApproval,
    activePendingDraftAnswers,
    activePendingQuestionIndex,
    activePendingProgress,
    activePendingResolvedAnswers,
    activePendingIsResponding,
    onSelectActivePendingUserInputOption,
    onChangeActivePendingUserInputCustomAnswer,
    onAdvanceActivePendingUserInput,
    onPreviousActivePendingUserInputQuestion,
  };
}

export type PendingResponses = ReturnType<typeof usePendingResponses>;
