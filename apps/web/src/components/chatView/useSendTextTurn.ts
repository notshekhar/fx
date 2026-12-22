import { useCallback } from "react";
import { newMessageId } from "~/lib/utils";
import { scopedThreadKey, scopeThreadRef } from "@loop/runtime/environment";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@loop/runtime/state/runtime";
import { formatOutgoingPrompt } from "./outgoingMessage";
import { useRightPanelStore } from "../../rightPanelStore";
import type { ChatViewCommands, ComposerDraftActions } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ChatPreferences } from "./useChatPreferences";
import type { ComposerHandles } from "./useComposerHandles";
import type { ThreadErrors } from "./useThreadErrors";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadPlan } from "./useThreadPlan";
import type { TurnDispatch } from "./useTurnDispatch";
import type { OptimisticMessages } from "./useOptimisticMessages";
import type { TimelineScroll } from "./useTimelineScroll";
import type { ThreadCheckout } from "./useThreadCheckout";
import type { PersistThreadSettings } from "./usePersistThreadSettings";

/** Turns sent without the composer: a plan follow-up, or a generated UI's submit button. */
export function useSendTextTurn({
  commands,
  drafts,
  route,
  prefs,
  composer,
  errors,
  thread,
  plan,
  dispatch,
  optimistic,
  scroll,
  checkout,
  persist,
}: {
  commands: ChatViewCommands;
  drafts: ComposerDraftActions;
  route: ThreadSource;
  prefs: ChatPreferences;
  composer: ComposerHandles;
  errors: ThreadErrors;
  thread: ActiveThreadState;
  plan: ThreadPlan;
  dispatch: TurnDispatch;
  optimistic: OptimisticMessages;
  scroll: TimelineScroll;
  checkout: ThreadCheckout;
  persist: PersistThreadSettings;
}) {
  const { startThreadTurn } = commands;
  const { setComposerDraftInteractionMode } = drafts;
  const { environmentId } = route;
  const { autoOpenPlanSidebar } = prefs;
  const { composerRef } = composer;
  const { setThreadError } = errors;
  const { activeThread, isServerThread, runtimeMode, activeThreadRef, interactionMode } = thread;
  const { activeProposedPlan, planSidebarDismissedForTurnRef } = plan;
  const {
    isSendBusy,
    isConnecting,
    sendInFlightRef,
    beginLocalDispatch,
    settleLocalDispatch,
    resetLocalDispatch,
  } = dispatch;
  const { setOptimisticUserMessages } = optimistic;
  const { followSentMessage, setTimelineAnchor } = scroll;
  const { localCheckoutBranchMismatch } = checkout;
  const { persistThreadSettingsForNextTurn } = persist;

  /**
   * Send `text` as the next user turn without going through the composer: a
   * plan follow-up, or what a UI's submit button produced. Only a plan
   * follow-up links the turn to the plan and opens the plan sidebar.
   */
  const sendTextTurn = useCallback(
    async ({
      text,
      interactionMode: nextInteractionMode,
      planFollowUp,
    }: {
      text: string;
      interactionMode: "default" | "plan";
      planFollowUp: boolean;
    }) => {
      if (
        !activeThread ||
        !isServerThread ||
        isSendBusy ||
        isConnecting ||
        sendInFlightRef.current
      ) {
        return;
      }

      const trimmed = text.trim();
      if (!trimmed) {
        return;
      }

      const sendCtx = composerRef.current?.getSendContext();
      if (!sendCtx?.providerAvailable) {
        return;
      }
      const {
        selectedProvider: ctxSelectedProvider,
        selectedModel: ctxSelectedModel,
        selectedProviderModels: ctxSelectedProviderModels,
        selectedPromptEffort: ctxSelectedPromptEffort,
        selectedModelSelection: ctxSelectedModelSelection,
      } = sendCtx;

      const threadIdForSend = activeThread.id;
      const messageIdForSend = newMessageId();
      const messageCreatedAt = new Date().toISOString();
      const outgoingMessageText = formatOutgoingPrompt({
        provider: ctxSelectedProvider,
        model: ctxSelectedModel,
        models: ctxSelectedProviderModels,
        effort: ctxSelectedPromptEffort,
        text: trimmed,
      });

      sendInFlightRef.current = true;
      beginLocalDispatch({ preparingWorktree: false });
      setThreadError(threadIdForSend, null);

      // Same as the other send path: follow only from the live edge, and never
      // anchor the sent row near the top.
      followSentMessage();
      setTimelineAnchor({
        threadKey: scopedThreadKey(scopeThreadRef(activeThread.environmentId, threadIdForSend)),
        messageId: null,
      });

      setOptimisticUserMessages((existing) => [
        ...existing,
        {
          id: messageIdForSend,
          role: "user",
          text: outgoingMessageText,
          turnId: null,
          createdAt: messageCreatedAt,
          updatedAt: messageCreatedAt,
          streaming: false,
        },
      ]);

      const settingsResult = await persistThreadSettingsForNextTurn({
        threadId: threadIdForSend,
        createdAt: messageCreatedAt,
        modelSelection: ctxSelectedModelSelection,
        ...(localCheckoutBranchMismatch
          ? { branch: localCheckoutBranchMismatch.currentBranch }
          : {}),
        runtimeMode,
        interactionMode: nextInteractionMode,
      });
      let failure: AtomCommandResult<unknown, unknown> | null =
        settingsResult._tag === "Failure" ? settingsResult : null;

      if (failure === null) {
        // Keep the mode toggle and plan-follow-up banner in sync immediately
        // while the same-thread implementation turn is starting.
        setComposerDraftInteractionMode(
          scopeThreadRef(activeThread.environmentId, threadIdForSend),
          nextInteractionMode,
        );

        const startResult = await startThreadTurn({
          environmentId,
          input: {
            threadId: threadIdForSend,
            message: {
              messageId: messageIdForSend,
              role: "user",
              text: outgoingMessageText,
              attachments: [],
            },
            modelSelection: ctxSelectedModelSelection,
            titleSeed: activeThread.title,
            runtimeMode,
            interactionMode: nextInteractionMode,
            ...(planFollowUp && nextInteractionMode === "default" && activeProposedPlan
              ? {
                  sourceProposedPlan: {
                    threadId: activeThread.id,
                    planId: activeProposedPlan.id,
                  },
                }
              : {}),
            createdAt: messageCreatedAt,
          },
        });
        failure = startResult._tag === "Failure" ? startResult : null;
      }

      if (failure === null) {
        // Optimistically open the plan sidebar when implementing (not refining).
        // "default" mode here means the agent is executing the plan, which produces
        // step-tracking activities that the sidebar will display.
        if (planFollowUp && nextInteractionMode === "default" && autoOpenPlanSidebar) {
          planSidebarDismissedForTurnRef.current = null;
          if (activeThreadRef) {
            useRightPanelStore.getState().open(activeThreadRef, "plan");
          }
        }
        sendInFlightRef.current = false;
        settleLocalDispatch();
        return;
      }

      setOptimisticUserMessages((existing) =>
        existing.filter((message) => message.id !== messageIdForSend),
      );
      if (!isAtomCommandInterrupted(failure)) {
        const error = squashAtomCommandFailure(failure);
        setThreadError(
          threadIdForSend,
          error instanceof Error
            ? error.message
            : planFollowUp
              ? "Failed to send plan follow-up."
              : "Failed to send.",
        );
      }
      sendInFlightRef.current = false;
      resetLocalDispatch();
    },
    [
      planSidebarDismissedForTurnRef,
      sendInFlightRef,
      setOptimisticUserMessages,
      setTimelineAnchor,
      activeThread,
      activeProposedPlan,
      beginLocalDispatch,
      isConnecting,
      isSendBusy,
      isServerThread,
      localCheckoutBranchMismatch,
      persistThreadSettingsForNextTurn,
      resetLocalDispatch,
      settleLocalDispatch,
      runtimeMode,
      setComposerDraftInteractionMode,
      setThreadError,
      startThreadTurn,
      autoOpenPlanSidebar,
      environmentId,
      composerRef,
    ],
  );

  const onSubmitPlanFollowUp = useCallback(
    (args: { text: string; interactionMode: "default" | "plan" }) =>
      sendTextTurn({ ...args, planFollowUp: true }),
    [sendTextTurn],
  );

  const onSubmitUi = useCallback(
    (text: string) => {
      void sendTextTurn({ text, interactionMode, planFollowUp: false });
    },
    [sendTextTurn, interactionMode],
  );
  return { onSubmitPlanFollowUp, onSubmitUi };
}

export type SendTextTurn = ReturnType<typeof useSendTextTurn>;
