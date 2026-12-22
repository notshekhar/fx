import { useCallback } from "react";
import { newThreadId, newMessageId } from "~/lib/utils";
import { truncate } from "@loop/shared/String";
import type { ModelSelection } from "@loop/contracts";
import {
  type AtomCommandResult,
  settlePromise,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@loop/runtime/state/runtime";
import { scopeThreadRef } from "@loop/runtime/environment";
import {
  buildPlanImplementationPrompt,
  buildPlanImplementationThreadTitle,
} from "../../proposedPlan";
import { formatOutgoingPrompt } from "./outgoingMessage";
import { waitForStartedServerThread } from "../ChatView.logic";
import { toastManager, stackedThreadToast } from "../ui/toast";
import type { ChatViewCommands } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ChatPreferences } from "./useChatPreferences";
import type { ComposerHandles } from "./useComposerHandles";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadEnvironmentState } from "./useThreadEnvironment";
import type { ThreadNavigation } from "./useThreadNavigation";
import type { ThreadPlan } from "./useThreadPlan";
import type { TurnDispatch } from "./useTurnDispatch";
import type { TimelineScroll } from "./useTimelineScroll";
import type { ThreadCheckout } from "./useThreadCheckout";

/** Starts the proposed plan in a thread of its own. */
export function useImplementPlan({
  commands,
  route,
  prefs,
  composer,
  thread,
  environment,
  navigation,
  plan,
  dispatch,
  scroll,
  checkout,
}: {
  commands: ChatViewCommands;
  route: ThreadSource;
  prefs: ChatPreferences;
  composer: ComposerHandles;
  thread: ActiveThreadState;
  environment: ThreadEnvironmentState;
  navigation: ThreadNavigation;
  plan: ThreadPlan;
  dispatch: TurnDispatch;
  scroll: TimelineScroll;
  checkout: ThreadCheckout;
}) {
  const { createThread, startThreadTurn, deleteThread } = commands;
  const { environmentId } = route;
  const { autoOpenPlanSidebar } = prefs;
  const { composerRef } = composer;
  const { activeThread, activeProject, isServerThread, runtimeMode } = thread;
  const { activeEnvironmentUnavailable } = environment;
  const { navigate } = navigation;
  const { activeProposedPlan, planSidebarOpenOnNextThreadRef } = plan;
  const { isSendBusy, isConnecting, sendInFlightRef, beginLocalDispatch, resetLocalDispatch } =
    dispatch;
  const { followSentMessage } = scroll;
  const { activeThreadBranch } = checkout;

  const onImplementPlanInNewThread = useCallback(async () => {
    if (
      !activeThread ||
      !activeProject ||
      !activeProposedPlan ||
      !isServerThread ||
      isSendBusy ||
      isConnecting ||
      activeEnvironmentUnavailable ||
      sendInFlightRef.current
    ) {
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

    const createdAt = new Date().toISOString();
    const nextThreadId = newThreadId();
    const planMarkdown = activeProposedPlan.planMarkdown;
    const implementationPrompt = buildPlanImplementationPrompt(planMarkdown);
    const outgoingImplementationPrompt = formatOutgoingPrompt({
      provider: ctxSelectedProvider,
      model: ctxSelectedModel,
      models: ctxSelectedProviderModels,
      effort: ctxSelectedPromptEffort,
      text: implementationPrompt,
    });
    const nextThreadTitle = truncate(buildPlanImplementationThreadTitle(planMarkdown));
    const nextThreadModelSelection: ModelSelection = ctxSelectedModelSelection;

    sendInFlightRef.current = true;
    beginLocalDispatch({ preparingWorktree: false });
    const finish = () => {
      sendInFlightRef.current = false;
      resetLocalDispatch();
    };

    const createResult = await createThread({
      environmentId,
      input: {
        threadId: nextThreadId,
        projectId: activeProject.id,
        title: nextThreadTitle,
        modelSelection: nextThreadModelSelection,
        runtimeMode,
        interactionMode: "default",
        branch: activeThreadBranch,
        worktreePath: activeThread.worktreePath,
        createdAt,
      },
    });
    let failure: AtomCommandResult<unknown, unknown> | null =
      createResult._tag === "Failure" ? createResult : null;

    if (failure === null) {
      const startResult = await startThreadTurn({
        environmentId,
        input: {
          threadId: nextThreadId,
          message: {
            messageId: newMessageId(),
            role: "user",
            text: outgoingImplementationPrompt,
            attachments: [],
          },
          modelSelection: ctxSelectedModelSelection,
          titleSeed: nextThreadTitle,
          runtimeMode,
          interactionMode: "default",
          sourceProposedPlan: {
            threadId: activeThread.id,
            planId: activeProposedPlan.id,
          },
          createdAt,
        },
      });
      failure = startResult._tag === "Failure" ? startResult : null;
    }

    if (failure === null) {
      const startedResult = await settlePromise(() =>
        waitForStartedServerThread(scopeThreadRef(activeThread.environmentId, nextThreadId)),
      );
      failure = startedResult._tag === "Failure" ? startedResult : null;
    }

    if (failure === null) {
      // Signal that the plan sidebar should open on the new thread when enabled.
      planSidebarOpenOnNextThreadRef.current = autoOpenPlanSidebar;
      const navigateResult = await settlePromise(() =>
        navigate({
          to: "/$environmentId/$threadId",
          params: {
            environmentId: activeThread.environmentId,
            threadId: nextThreadId,
          },
        }),
      );
      failure = navigateResult._tag === "Failure" ? navigateResult : null;
    }

    if (failure !== null) {
      const cleanupResult = await deleteThread({
        environmentId,
        input: {
          threadId: nextThreadId,
        },
      });
      if (cleanupResult._tag === "Failure" && !isAtomCommandInterrupted(cleanupResult)) {
        console.warn(
          "Failed to clean up implementation thread after start failure.",
          squashAtomCommandFailure(cleanupResult),
        );
      }
      if (!isAtomCommandInterrupted(failure)) {
        const error = squashAtomCommandFailure(failure);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Could not start implementation thread",
            description:
              error instanceof Error
                ? error.message
                : "An error occurred while creating the new thread.",
          }),
        );
      }
    }
    finish();
  }, [
    planSidebarOpenOnNextThreadRef,
    sendInFlightRef,
    activeProject,
    activeProposedPlan,
    activeThreadBranch,
    activeThread,
    beginLocalDispatch,
    activeEnvironmentUnavailable,
    createThread,
    deleteThread,
    isConnecting,
    isSendBusy,
    isServerThread,
    navigate,
    resetLocalDispatch,
    runtimeMode,
    startThreadTurn,
    autoOpenPlanSidebar,
    environmentId,
    composerRef,
    followSentMessage,
  ]);
  return { onImplementPlanInNewThread };
}

export type ImplementPlan = ReturnType<typeof useImplementPlan>;
