import type { TurnId, ServerProvider } from "@loop/contracts";
import { ChatComposer } from "../chat/ChatComposer";
import { SubagentBar } from "../loop/SubagentBar";
import type { Thread } from "../../types";
import type { ThreadSource } from "./useThreadSource";
import type { ChatPreferences } from "./useChatPreferences";
import type { ComposerHandles } from "./useComposerHandles";
import type { ThreadErrors } from "./useThreadErrors";
import type { ComposerOverlayState } from "./useComposerOverlay";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadEnvironmentState } from "./useThreadEnvironment";
import type { RightPanelState } from "./useRightPanelState";
import type { ThreadNavigation } from "./useThreadNavigation";
import type { ThreadActivity } from "./useThreadActivity";
import type { ThreadPlan } from "./useThreadPlan";
import type { TurnDispatch } from "./useTurnDispatch";
import type { DraftHero } from "./useDraftHero";
import type { ThreadProviderState } from "./useThreadProvider";
import type { ThreadWorkspace } from "./useThreadWorkspace";
import type { PendingResponses } from "./usePendingResponses";
import type { ExpandedImageState } from "./useExpandedImage";
import type { ParkedThread } from "./useParkedThread";
import type { SendMessage } from "./useSendMessage";
import type { InterruptTurn } from "./useInterruptTurn";
import type { ImplementPlan } from "./useImplementPlan";
import type { ModelSelectionActions } from "./useModelSelection";

/** The composer, wired to the open thread. */
export function ChatInput({
  route,
  prefs,
  composer,
  errors,
  overlay,
  thread,
  environment,
  panel,
  navigation,
  activity,
  plan,
  dispatch,
  hero,
  provider,
  workspace,
  pending,
  image,
  parked,
  send,
  interrupt,
  implement,
  model,
  forceExpandedMobileComposer,
  activeThread,
}: {
  route: ThreadSource;
  prefs: ChatPreferences;
  composer: ComposerHandles;
  errors: ThreadErrors;
  overlay: ComposerOverlayState;
  thread: ActiveThreadState;
  environment: ThreadEnvironmentState;
  panel: RightPanelState;
  navigation: ThreadNavigation;
  activity: ThreadActivity;
  plan: ThreadPlan;
  dispatch: TurnDispatch;
  hero: DraftHero;
  provider: ThreadProviderState;
  workspace: ThreadWorkspace;
  pending: PendingResponses;
  image: ExpandedImageState;
  parked: ParkedThread;
  send: SendMessage;
  interrupt: InterruptTurn;
  implement: ImplementPlan;
  model: ModelSelectionActions;
  forceExpandedMobileComposer: boolean;
  activeThread: Thread;
}) {
  const {
    composerDraftTarget,
    environmentId,
    routeKind,
    routeThreadRef,
    draftId,
    threadDetailLoading,
  } = route;
  const { resolvedTheme, settings, keybindings } = prefs;
  const {
    composerRef,
    promptRef,
    composerImagesRef,
    composerElementContextsRef,
    focusComposer,
    scheduleComposerFocus,
  } = composer;
  const { setThreadError } = errors;
  const { setComposerToolbarSlot, composerDock } = overlay;
  const { activeThreadId, isServerThread, isLocalDraftThread, activeProject, phase } = thread;
  const { activeEnvironmentUnavailableState, providerStatuses } = environment;
  const { planSidebarOpen } = panel;
  const { handleNewThreadInActiveProject } = navigation;
  const { activePendingApproval, pendingApprovals, pendingUserInputs } = activity;
  const {
    showPlanFollowUpPrompt,
    activeProposedPlan,
    activePlan,
    sidebarProposedPlan,
    planSidebarLabel,
    togglePlanSidebar,
  } = plan;
  const { isConnecting, isSendBusy, isSendAccepted, isPreparingWorktree } = dispatch;
  const { isDraftHeroState } = hero;
  const { lockedProvider } = provider;
  const { gitCwd } = workspace;
  const {
    activePendingProgress,
    activePendingResolvedAnswers,
    activePendingIsResponding,
    activePendingDraftAnswers,
    activePendingQuestionIndex,
    respondingRequestIds,
    onRespondToApproval,
    onSelectActivePendingUserInputOption,
    onAdvanceActivePendingUserInput,
    onPreviousActivePendingUserInputQuestion,
    onChangeActivePendingUserInputCustomAnswer,
  } = pending;
  const { onExpandTimelineImage } = image;
  const { activeThreadShell } = parked;
  const { onSend } = send;
  const { onInterrupt, onEscapeInterrupt } = interrupt;
  const { onImplementPlanInNewThread } = implement;
  const { lastModelSelection, onProviderModelSelect, getModelDisabledReason } = model;
  return (
    <ChatComposer
      onNewThread={handleNewThreadInActiveProject}
      composerRef={composerRef}
      composerDraftTarget={composerDraftTarget}
      environmentId={environmentId}
      routeKind={routeKind}
      routeThreadRef={routeThreadRef}
      draftId={draftId}
      activeThreadId={activeThreadId}
      activeThreadEnvironmentId={activeThread?.environmentId}
      activeThread={activeThread}
      isServerThread={isServerThread}
      isLocalDraftThread={isLocalDraftThread}
      forceExpandedOnMobile={forceExpandedMobileComposer && isDraftHeroState}
      projectSelectionRequired={isLocalDraftThread && activeProject === null}
      // Stop and Escape work from the moment the agent has the message.
      phase={isSendAccepted ? "running" : phase}
      isConnecting={isConnecting}
      isSendBusy={isSendBusy}
      sendDisabledReason={threadDetailLoading ? "Messages loading" : null}
      isPreparingWorktree={isPreparingWorktree}
      environmentUnavailable={activeEnvironmentUnavailableState}
      activePendingApproval={activePendingApproval}
      pendingApprovals={pendingApprovals}
      pendingUserInputs={pendingUserInputs}
      activePendingProgress={activePendingProgress}
      activePendingResolvedAnswers={activePendingResolvedAnswers}
      activePendingIsResponding={activePendingIsResponding}
      activePendingDraftAnswers={activePendingDraftAnswers}
      activePendingQuestionIndex={activePendingQuestionIndex}
      respondingRequestIds={respondingRequestIds}
      showPlanFollowUpPrompt={showPlanFollowUpPrompt}
      activeProposedPlan={activeProposedPlan}
      activePlan={activePlan as { turnId?: TurnId } | null}
      sidebarProposedPlan={sidebarProposedPlan as { turnId?: TurnId } | null}
      planSidebarLabel={planSidebarLabel}
      planSidebarOpen={planSidebarOpen}
      lockedProvider={lockedProvider}
      providerStatuses={providerStatuses as ServerProvider[]}
      activeProjectDefaultModelSelection={
        lastModelSelection ?? activeProject?.defaultModelSelection
      }
      activeThreadModelSelection={activeThread?.modelSelection}
      activeThreadActivities={activeThread?.activities}
      resolvedTheme={resolvedTheme}
      settings={settings}
      keybindings={keybindings}
      gitCwd={gitCwd}
      promptRef={promptRef}
      composerImagesRef={composerImagesRef}
      composerElementContextsRef={composerElementContextsRef}
      onSend={onSend}
      onInterrupt={onInterrupt}
      onEscapeInterrupt={onEscapeInterrupt}
      onImplementPlanInNewThread={onImplementPlanInNewThread}
      onRespondToApproval={onRespondToApproval}
      onSelectActivePendingUserInputOption={onSelectActivePendingUserInputOption}
      onAdvanceActivePendingUserInput={onAdvanceActivePendingUserInput}
      onPreviousActivePendingUserInputQuestion={onPreviousActivePendingUserInputQuestion}
      onChangeActivePendingUserInputCustomAnswer={onChangeActivePendingUserInputCustomAnswer}
      onProviderModelSelect={onProviderModelSelect}
      getModelDisabledReason={getModelDisabledReason}
      togglePlanSidebar={togglePlanSidebar}
      focusComposer={focusComposer}
      scheduleComposerFocus={scheduleComposerFocus}
      setThreadError={setThreadError}
      onExpandImage={onExpandTimelineImage}
      onToolbarSlotChange={setComposerToolbarSlot}
      inputDock={composerDock}
      readOnlyRow={
        activeThreadShell?.threadKind === "subagent" ? (
          <SubagentBar onStop={onInterrupt} running={phase === "running"} />
        ) : undefined
      }
    />
  );
}
