import { useMemo } from "react";
import { isTaskListFinished } from "../../../session-logic";
import { deriveComposerSendState } from "../../ChatView.logic";
import type { ChatComposerProps } from "./types";
import type { ComposerDraft } from "./useComposerDraft";
import type { ComposerModel } from "./useComposerModel";

/** What the composer can do right now: send, answer, approve, or wait. */
export function useComposerStatus(
  props: ChatComposerProps,
  draft: ComposerDraft,
  model: ComposerModel,
) {
  const { activePendingProgress, activePlan, activeThread, pendingUserInputs } = props;
  const { activePendingIsResponding, activePendingResolvedAnswers } = props;
  const { noProviderAvailable } = model;
  // Messages sent mid-turn that the agent has not taken in yet.
  const queuedCount = useMemo(
    () => activeThread?.messages.filter((message) => message.queued === true).length ?? 0,
    [activeThread?.messages],
  );
  const composerSendState = useComposerSendState(draft);

  // A finished task list hides the button (and the panel's open state no
  // longer holds it up); a delivered plan still shows it.
  const tasksFinished = isTaskListFinished(activePlan);
  const showPlanSidebarToggle = Boolean(
    props.sidebarProposedPlan || (!tasksFinished && (activePlan || props.planSidebarOpen)),
  );
  const pendingPrimaryAction = useMemo(
    () =>
      activePendingProgress
        ? {
            questionIndex: activePendingProgress.questionIndex,
            isLastQuestion: activePendingProgress.isLastQuestion,
            canAdvance: activePendingProgress.canAdvance,
            isResponding: activePendingIsResponding,
            isComplete: Boolean(activePendingResolvedAnswers),
          }
        : null,
    [activePendingIsResponding, activePendingProgress, activePendingResolvedAnswers],
  );

  return {
    isSendDisabled: props.sendDisabledReason !== null,
    isComposerApprovalState: props.activePendingApproval !== null,
    activePendingUserInput: pendingUserInputs[0] ?? null,
    /** The machine, the agent or the project is missing, so nothing can go. */
    isEnvironmentUnavailable:
      props.environmentUnavailable !== null || noProviderAvailable || props.projectSelectionRequired,
    queuedCount,
    composerSendState,
    showPlanSidebarToggle,
    pendingPrimaryAction,
  };
}

export type ComposerStatus = ReturnType<typeof useComposerStatus>;

function useComposerSendState(draft: ComposerDraft) {
  const {
    prompt,
    composerImages,
    composerElementContexts,
    composerPreviewAnnotations,
    composerReviewComments,
    composerTerminalContextCount,
  } = draft;
  return useMemo(
    () =>
      deriveComposerSendState({
        prompt,
        imageCount: composerImages.length,
        elementContextCount:
          composerElementContexts.length +
          composerPreviewAnnotations.length +
          composerReviewComments.length +
          composerTerminalContextCount,
      }),
    [
      composerTerminalContextCount,
      composerElementContexts.length,
      composerImages.length,
      composerPreviewAnnotations.length,
      composerReviewComments.length,
      prompt,
    ],
  );
}
