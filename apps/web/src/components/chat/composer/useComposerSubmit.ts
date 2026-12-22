import { type RefObject, useCallback } from "react";
import type { ThreadId } from "@loop/contracts";
import { interruptAndSendQueued } from "~/loop/handlers/dispatch";
import { toastManager } from "../../ui/toast";
import type { ChatComposerProps } from "./types";
import type { ComposerModel } from "./useComposerModel";
import type { ComposerStatus } from "./useComposerStatus";
import type { MobileComposer } from "./useMobileComposer";

/** Sending: the message, or what is already queued behind a running turn. */
export function useComposerSubmit({
  props,
  model,
  status,
  mobile,
  pendingImageCompressionsRef,
}: {
  props: ChatComposerProps;
  model: ComposerModel;
  status: ComposerStatus;
  mobile: MobileComposer;
  pendingImageCompressionsRef: RefObject<Map<ThreadId, number>>;
}) {
  const { activeThreadId, onSend, phase, setThreadError } = props;
  const { onEscapeInterrupt, onInterrupt } = props;
  const { noProviderAvailable } = model;
  const { composerSendState, isSendDisabled, queuedCount } = status;
  const { blurMobileComposerAfterSend } = mobile;
  const shouldBlurMobileComposerOnSubmit = useShouldBlurOnSubmit(props, model, status, mobile);

  const sendQueuedNow = useCallback(
    (event?: { preventDefault: () => void }) => {
      if (!activeThreadId) return;
      event?.preventDefault();
      void interruptAndSendQueued(activeThreadId).catch((error: unknown) => {
        setThreadError(
          activeThreadId,
          error instanceof Error ? error.message : "Failed to interrupt the current turn.",
        );
      });
    },
    [activeThreadId, setThreadError],
  );

  const submitComposer = useCallback(
    (event?: { preventDefault: () => void }) => {
      if (noProviderAvailable || isSendDisabled) {
        event?.preventDefault();
        return;
      }
      // A send while a pasted image is still compressing would strand that
      // image: the turn snapshot wouldn't include it, and it would surface
      // in the *next* draft instead. Only oversized images hit this — small
      // files clear the pending counter within a microtask.
      if (activeThreadId && (pendingImageCompressionsRef.current.get(activeThreadId) ?? 0) > 0) {
        event?.preventDefault();
        toastManager.add({
          type: "info",
          title: "Still compressing a pasted image.",
          description: "Send again once its thumbnail appears.",
        });
        return;
      }
      // Submitting nothing while messages wait behind a running turn: stop it
      // and send them now, rather than after it finishes.
      if (
        phase === "running" &&
        queuedCount > 0 &&
        activeThreadId &&
        !composerSendState.hasSendableContent
      ) {
        sendQueuedNow(event);
        return;
      }
      onSend(event);
      if (shouldBlurMobileComposerOnSubmit()) {
        blurMobileComposerAfterSend();
      }
    },
    [
      activeThreadId,
      blurMobileComposerAfterSend,
      composerSendState.hasSendableContent,
      isSendDisabled,
      phase,
      queuedCount,
      sendQueuedNow,
      noProviderAvailable,
      onSend,
      pendingImageCompressionsRef,
      shouldBlurMobileComposerOnSubmit,
    ],
  );

  const interruptFromEscape = useCallback(() => {
    if (onEscapeInterrupt) onEscapeInterrupt();
    else void onInterrupt();
  }, [onEscapeInterrupt, onInterrupt]);

  return { sendQueuedNow, submitComposer, interruptFromEscape };
}

export type ComposerSubmit = ReturnType<typeof useComposerSubmit>;

/** Whether this submit really sends, so a phone's keyboard should go away with it. */
function useShouldBlurOnSubmit(
  props: ChatComposerProps,
  { noProviderAvailable }: ComposerModel,
  { composerSendState, isSendDisabled }: ComposerStatus,
  { isMobileViewport }: MobileComposer,
): () => boolean {
  const { activePendingProgress, activePendingResolvedAnswers, environmentUnavailable } = props;
  const { isConnecting, isSendBusy, phase, showPlanFollowUpPrompt } = props;
  return useCallback(() => {
    if (!isMobileViewport) return false;
    if (
      isSendBusy ||
      isSendDisabled ||
      isConnecting ||
      noProviderAvailable ||
      environmentUnavailable !== null ||
      phase === "running"
    ) {
      return false;
    }
    if (activePendingProgress) {
      return activePendingProgress.isLastQuestion && Boolean(activePendingResolvedAnswers);
    }
    return showPlanFollowUpPrompt || composerSendState.hasSendableContent;
  }, [
    activePendingProgress,
    activePendingResolvedAnswers,
    composerSendState.hasSendableContent,
    environmentUnavailable,
    isConnecting,
    isMobileViewport,
    isSendBusy,
    isSendDisabled,
    noProviderAvailable,
    phase,
    showPlanFollowUpPrompt,
  ]);
}
