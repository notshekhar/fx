import { newMessageId, randomHex } from "~/lib/utils";
import { scopedThreadKey, scopeThreadRef } from "@loop/runtime/environment";
import { stripInlineImageTokens } from "@loop/shared/composerInlineTokens";
import { truncate } from "@loop/shared/String";
import { createModelSelection } from "@loop/shared/model";
import { DEFAULT_MODEL } from "@loop/contracts";
import {
  type AtomCommandResult,
  settlePromise,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@loop/runtime/state/runtime";
import { buildTemporaryWorktreeBranchName } from "@loop/shared/git";
import {
  terminalContextKey,
  pendingTerminalContexts,
  useTerminalContextStore,
} from "../../terminal/terminalContext";
import { deriveComposerSendState } from "../ChatView.logic";
import { resolvePlanFollowUpSubmission } from "../../proposedPlan";
import { parseStandaloneComposerSlashCommand } from "../../composer-logic";
import { toastManager, stackedThreadToast } from "../ui/toast";
import {
  inlineImagesFirst,
  formatOutgoingPrompt,
  type ComposerSnapshot,
  messageTextFor,
  optimisticAttachmentsFor,
  readTurnAttachments,
  titleSeedFor,
} from "./outgoingMessage";
import { rememberSentMessage } from "./sentMessages";
import type { ChatViewCommands } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ComposerHandles } from "./useComposerHandles";
import type { ComposerContent } from "./useComposerContent";
import type { ThreadErrors } from "./useThreadErrors";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadEnvironmentState } from "./useThreadEnvironment";
import type { ThreadNavigation } from "./useThreadNavigation";
import type { ThreadPlan } from "./useThreadPlan";
import type { TurnDispatch } from "./useTurnDispatch";
import type { OptimisticMessages } from "./useOptimisticMessages";
import type { DraftHero } from "./useDraftHero";
import type { PendingResponses } from "./usePendingResponses";
import type { TimelineScroll } from "./useTimelineScroll";
import type { ThreadCheckout } from "./useThreadCheckout";
import type { PersistThreadSettings } from "./usePersistThreadSettings";
import type { SendTextTurn } from "./useSendTextTurn";

type TurnBootstrap = NonNullable<
  Parameters<ChatViewCommands["startThreadTurn"]>[0]["input"]["bootstrap"]
>;

/** What the server sets up before a thread's first turn: the thread, a worktree, or nothing. */
function turnBootstrap({
  createThread,
  worktree,
}: {
  createThread: TurnBootstrap["createThread"] | null;
  worktree: { projectCwd: string; baseBranch: string; startFromOrigin: boolean } | null;
}): TurnBootstrap | undefined {
  if (!createThread && !worktree) return undefined;
  return {
    ...(createThread ? { createThread } : {}),
    ...(worktree
      ? {
          prepareWorktree: {
            projectCwd: worktree.projectCwd,
            baseBranch: worktree.baseBranch,
            branch: buildTemporaryWorktreeBranchName(randomHex),
            ...(worktree.startFromOrigin ? { startFromOrigin: true } : {}),
          },
          runSetupScript: true,
        }
      : {}),
  };
}

/** Sends what is in the composer as the next turn. */
export function useSendMessage({
  commands,
  route,
  composer,
  content,
  errors,
  thread,
  environment,
  navigation,
  plan,
  dispatch,
  optimistic,
  hero,
  pending,
  scroll,
  checkout,
  persist,
  textTurn,
}: {
  commands: ChatViewCommands;
  route: ThreadSource;
  composer: ComposerHandles;
  content: ComposerContent;
  errors: ThreadErrors;
  thread: ActiveThreadState;
  environment: ThreadEnvironmentState;
  navigation: ThreadNavigation;
  plan: ThreadPlan;
  dispatch: TurnDispatch;
  optimistic: OptimisticMessages;
  hero: DraftHero;
  pending: PendingResponses;
  scroll: TimelineScroll;
  checkout: ThreadCheckout;
  persist: PersistThreadSettings;
  textTurn: SendTextTurn;
}) {
  const { updateThreadMetadata, startThreadTurn } = commands;
  const { threadDetailLoading, composerDraftTarget, environmentId } = route;
  const { composerRef, promptRef } = composer;
  const { clearComposer, isComposerEmpty, restoreComposer } = content;
  const { setThreadError } = errors;
  const {
    activeThread,
    activeProject,
    isServerThread,
    activeThreadKey,
    runtimeMode,
    interactionMode,
    isLocalDraftThread,
  } = thread;
  const { activeEnvironmentUnavailable } = environment;
  const { handleNewThreadInActiveProject } = navigation;
  const { showPlanFollowUpPrompt, activeProposedPlan } = plan;
  const {
    isSendBusy,
    isConnecting,
    sendInFlightRef,
    beginLocalDispatch,
    settleLocalDispatch,
    resetLocalDispatch,
  } = dispatch;
  const { setOptimisticUserMessages, dropOptimisticMessage } = optimistic;
  const { isDraftHeroState, dockDraftHero, undockDraftHero } = hero;
  const { activePendingProgress, onAdvanceActivePendingUserInput } = pending;
  const { followSentMessage, setTimelineAnchor } = scroll;
  const { sendEnvMode, activeThreadBranch, localCheckoutBranchMismatch, startFromOrigin } =
    checkout;
  const { persistThreadSettingsForNextTurn } = persist;
  const { onSubmitPlanFollowUp } = textTurn;

  const onSend = async (e?: { preventDefault: () => void }) => {
    e?.preventDefault();
    if (
      !activeThread ||
      // Busy for a moment after a send is accepted too, until its turn shows.
      // A message sent then queues behind that turn, except in a thread still
      // being made; ignoring it lost the Enter of anyone typing fast.
      (isSendBusy && isLocalDraftThread) ||
      isConnecting ||
      threadDetailLoading ||
      activeEnvironmentUnavailable ||
      sendInFlightRef.current
    )
      return;
    if (activePendingProgress) {
      onAdvanceActivePendingUserInput();
      return;
    }
    const sendCtx = composerRef.current?.getSendContext();
    if (!sendCtx?.providerAvailable) return;
    const {
      images: composerImages,
      elementContexts: composerElementContexts,
      previewAnnotations: composerPreviewAnnotations,
      reviewComments: composerReviewComments,
      selectedProvider: ctxSelectedProvider,
      selectedModel: ctxSelectedModel,
      selectedProviderModels: ctxSelectedProviderModels,
      selectedPromptEffort: ctxSelectedPromptEffort,
      selectedModelSelection: ctxSelectedModelSelection,
    } = sendCtx;
    const promptForSend = promptRef.current;
    const terminalContextThreadKey = terminalContextKey(composerDraftTarget);
    const composerTerminalContexts = pendingTerminalContexts(terminalContextThreadKey);
    const { trimmedPrompt: trimmed, hasSendableContent } = deriveComposerSendState({
      prompt: promptForSend,
      imageCount: composerImages.length,
      elementContextCount:
        composerElementContexts.length +
        composerPreviewAnnotations.length +
        composerReviewComments.length +
        composerTerminalContexts.length,
    });
    if (showPlanFollowUpPrompt && activeProposedPlan) {
      const followUp = resolvePlanFollowUpSubmission({
        draftText: trimmed,
        planMarkdown: activeProposedPlan.planMarkdown,
      });
      clearComposer();
      await onSubmitPlanFollowUp({
        text: followUp.text,
        interactionMode: followUp.interactionMode,
      });
      return;
    }
    const standaloneSlashCommand =
      composerImages.length === 0 &&
      composerElementContexts.length === 0 &&
      composerPreviewAnnotations.length === 0 &&
      composerReviewComments.length === 0 &&
      composerTerminalContexts.length === 0
        ? parseStandaloneComposerSlashCommand(trimmed)
        : null;
    if (standaloneSlashCommand) {
      // `/clear` and `/new` start a fresh session, which here is a new thread
      // in the project already open. The prompt is cleared first, or the text
      // is still sitting there afterwards.
      clearComposer();
      handleNewThreadInActiveProject();
      return;
    }
    if (!hasSendableContent) {
      return;
    }
    if (!activeProject) {
      toastManager.add(
        stackedThreadToast({
          type: "warning",
          title: "Choose a project first",
          description: "This draft no longer points to an available project.",
        }),
      );
      return;
    }
    const threadIdForSend = activeThread.id;
    const isFirstMessage = !isServerThread || activeThread.messages.length === 0;
    const baseBranchForWorktree =
      isFirstMessage && sendEnvMode === "worktree" && !activeThread.worktreePath
        ? activeThreadBranch
        : null;

    // In worktree mode, require an explicit base branch so we don't silently
    // fall back to local execution when branch selection is missing.
    const shouldCreateWorktree =
      isFirstMessage && sendEnvMode === "worktree" && !activeThread.worktreePath;
    if (shouldCreateWorktree && !activeThreadBranch) {
      setThreadError(threadIdForSend, "Select a base branch before sending in New worktree mode.");
      return;
    }

    sendInFlightRef.current = true;
    if (isDraftHeroState && activeThreadKey) {
      await dockDraftHero(activeThreadKey);
    }
    beginLocalDispatch({ preparingWorktree: Boolean(baseBranchForWorktree) });

    // Inline images first, in the order they sit in the prompt: the send pairs
    // the prompt's k-th image token with the k-th attachment.
    const snapshot: ComposerSnapshot = {
      prompt: promptForSend,
      images: inlineImagesFirst(composerImages, promptForSend),
      elementContexts: [...composerElementContexts],
      previewAnnotations: [...composerPreviewAnnotations],
      reviewComments: [...composerReviewComments],
      terminalContexts: composerTerminalContexts,
    };
    const messageText = messageTextFor(snapshot);
    if (terminalContextThreadKey) {
      useTerminalContextStore.getState().clear(terminalContextThreadKey);
    }
    const messageIdForSend = newMessageId();
    const messageCreatedAt = new Date().toISOString();
    const outgoingMessageText = formatOutgoingPrompt({
      provider: ctxSelectedProvider,
      model: ctxSelectedModel,
      models: ctxSelectedProviderModels,
      effort: ctxSelectedPromptEffort,
      text: messageText,
    });
    rememberSentMessage(messageIdForSend, snapshot);
    const turnAttachmentsPromise = readTurnAttachments(snapshot.images);
    const optimisticAttachments = optimisticAttachmentsFor(snapshot.images);
    // Upstream anchored the sent row near the top and let the reply stream into
    // reserved space below it, which is why `setTimelineAnchor` takes no
    // message here: an anchor keeps `maintainScrollAtEnd` switched off for the
    // rest of the thread's life, and following then depended on the timeline
    // effect firing, which a row growing under streamed text does not do.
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
        text: stripInlineImageTokens(outgoingMessageText),
        ...(optimisticAttachments.length > 0 ? { attachments: optimisticAttachments } : {}),
        turnId: null,
        createdAt: messageCreatedAt,
        updatedAt: messageCreatedAt,
        streaming: false,
      },
    ]);
    setThreadError(threadIdForSend, null);
    clearComposer();

    const title = truncate(titleSeedFor(trimmed, snapshot.images, snapshot.elementContexts));
    let failure: AtomCommandResult<unknown, unknown> | null = null;
    // Auto-title from first message
    if (isFirstMessage && isServerThread) {
      const titleResult = await updateThreadMetadata({
        environmentId,
        input: {
          threadId: threadIdForSend,
          title,
        },
      });
      if (titleResult._tag === "Failure") {
        failure = titleResult;
      }
    }

    if (failure === null && isServerThread) {
      const settingsResult = await persistThreadSettingsForNextTurn({
        threadId: threadIdForSend,
        createdAt: messageCreatedAt,
        ...(ctxSelectedModel ? { modelSelection: ctxSelectedModelSelection } : {}),
        ...(localCheckoutBranchMismatch
          ? { branch: localCheckoutBranchMismatch.currentBranch }
          : {}),
        runtimeMode,
        interactionMode,
      });
      if (settingsResult._tag === "Failure") {
        failure = settingsResult;
      }
    }

    const turnAttachmentsResult = await settlePromise(() => turnAttachmentsPromise);
    if (failure === null && turnAttachmentsResult._tag === "Failure") {
      failure = turnAttachmentsResult;
    }

    let turnStartSucceeded = false;
    if (failure === null && turnAttachmentsResult._tag === "Success") {
      const bootstrap = turnBootstrap({
        createThread: isLocalDraftThread
          ? {
              projectId: activeProject.id,
              title,
              modelSelection: createModelSelection(
                ctxSelectedModelSelection.instanceId,
                ctxSelectedModel || activeProject.defaultModelSelection?.model || DEFAULT_MODEL,
                ctxSelectedModelSelection.options,
              ),
              runtimeMode,
              interactionMode,
              branch: activeThreadBranch,
              worktreePath: activeThread.worktreePath,
              createdAt: activeThread.createdAt,
            }
          : null,
        worktree: baseBranchForWorktree
          ? {
              projectCwd: activeProject.workspaceRoot,
              baseBranch: baseBranchForWorktree,
              startFromOrigin,
            }
          : null,
      });
      beginLocalDispatch({ preparingWorktree: false });
      const startResult = await startThreadTurn({
        environmentId,
        input: {
          threadId: threadIdForSend,
          message: {
            messageId: messageIdForSend,
            role: "user",
            text: outgoingMessageText,
            attachments: turnAttachmentsResult.value,
          },
          modelSelection: ctxSelectedModelSelection,
          titleSeed: title,
          runtimeMode,
          interactionMode,
          ...(bootstrap ? { bootstrap } : {}),
          createdAt: messageCreatedAt,
        },
      });
      if (startResult._tag === "Failure") {
        failure = startResult;
      } else {
        turnStartSucceeded = true;
      }
    }

    if (failure !== null) {
      if (isComposerEmpty()) {
        dropOptimisticMessage(messageIdForSend);
        restoreComposer(snapshot);
      }
      if (!isAtomCommandInterrupted(failure)) {
        const error = squashAtomCommandFailure(failure);
        setThreadError(
          threadIdForSend,
          error instanceof Error ? error.message : "Failed to send message.",
        );
      }
    }
    sendInFlightRef.current = false;
    if (!turnStartSucceeded) {
      undockDraftHero();
    }
    // Settled. A failure is over now; an accepted send waits for the
    // server's state to show its turn (`settleLocalDispatch`).
    if (turnStartSucceeded) settleLocalDispatch();
    else resetLocalDispatch();
  };
  return { onSend };
}

export type SendMessage = ReturnType<typeof useSendMessage>;
