import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  shouldUseCompactComposerFooter,
  shouldUseCompactComposerPrimaryActions,
} from "../../composerFooterLayout";
import type { ChatComposerProps } from "./types";
import type { ComposerStatus } from "./useComposerStatus";

/** Measures the form, so the footer can fold its controls when they stop fitting. */
export function useComposerFooterLayout(
  props: ChatComposerProps,
  prompt: string,
  status: ComposerStatus,
) {
  const composerFormRef = useRef<HTMLFormElement>(null);
  const [isComposerFooterCompact, setIsComposerFooterCompact] = useState(false);
  const [isComposerPrimaryActionsCompact, setIsComposerPrimaryActionsCompact] = useState(false);
  const { activeThreadId } = props;
  const composerFooterHasWideActions =
    props.showPlanFollowUpPrompt || props.activePendingProgress !== null;
  const composerFooterActionLayoutKey = useFooterActionLayoutKey(props, prompt, status);

  useLayoutEffect(() => {
    const composerForm = composerFormRef.current;
    if (!composerForm) return;
    const measureComposerFormWidth = () => composerForm.clientWidth;
    const measureFooterCompactness = () => {
      const composerFormWidth = measureComposerFormWidth();
      const footerCompact = shouldUseCompactComposerFooter(composerFormWidth, {
        hasWideActions: composerFooterHasWideActions,
      });
      const primaryActionsCompact =
        footerCompact &&
        shouldUseCompactComposerPrimaryActions(composerFormWidth, {
          hasWideActions: composerFooterHasWideActions,
        });
      return {
        primaryActionsCompact,
        footerCompact,
      };
    };

    const initialCompactness = measureFooterCompactness();
    setIsComposerPrimaryActionsCompact(initialCompactness.primaryActionsCompact);
    setIsComposerFooterCompact(initialCompactness.footerCompact);
    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      const nextCompactness = measureFooterCompactness();
      setIsComposerPrimaryActionsCompact((previous) =>
        previous === nextCompactness.primaryActionsCompact
          ? previous
          : nextCompactness.primaryActionsCompact,
      );
      setIsComposerFooterCompact((previous) =>
        previous === nextCompactness.footerCompact ? previous : nextCompactness.footerCompact,
      );
    });

    observer.observe(composerForm);
    return () => {
      observer.disconnect();
    };
  }, [activeThreadId, composerFooterActionLayoutKey, composerFooterHasWideActions]);

  return { composerFormRef, isComposerFooterCompact, isComposerPrimaryActionsCompact };
}

export type ComposerFooterLayout = ReturnType<typeof useComposerFooterLayout>;

/** Changes whenever the footer's actions change width, so they are measured again. */
function useFooterActionLayoutKey(
  props: ChatComposerProps,
  prompt: string,
  { composerSendState }: ComposerStatus,
): string {
  const { activePendingIsResponding, activePendingProgress, phase, showPlanFollowUpPrompt } = props;
  const { isConnecting, isPreparingWorktree, isSendBusy } = props;
  return useMemo(() => {
    if (activePendingProgress) {
      return `pending:${activePendingProgress.questionIndex}:${activePendingProgress.isLastQuestion}:${activePendingIsResponding}`;
    }
    if (phase === "running") {
      return "running";
    }
    if (showPlanFollowUpPrompt) {
      return prompt.trim().length > 0 ? "plan:refine" : "plan:implement";
    }
    return `idle:${composerSendState.hasSendableContent}:${isSendBusy}:${isConnecting}:${isPreparingWorktree}`;
  }, [
    activePendingIsResponding,
    activePendingProgress,
    composerSendState.hasSendableContent,
    isConnecting,
    isPreparingWorktree,
    isSendBusy,
    phase,
    prompt,
    showPlanFollowUpPrompt,
  ]);
}
