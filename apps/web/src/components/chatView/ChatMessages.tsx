import { ChevronDownIcon } from "lucide-react";
import type { ServerProvider } from "@loop/contracts";
import { BranchProvider } from "../loop/BranchControls";
import { ArtifactThreadContext } from "../loop/ArtifactCard";
import { GenUiSubmitContext } from "../chat/genui/genuiContext";
import { MessagesTimeline } from "../chat/MessagesTimeline";
import { NewThreadStart } from "../chat/NewThreadStart";
import type { Thread } from "../../types";
import type { ThreadSource } from "./useThreadSource";
import type { ChatPreferences } from "./useChatPreferences";
import type { ComposerHandles } from "./useComposerHandles";
import type { ComposerOverlayState } from "./useComposerOverlay";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadNavigation } from "./useThreadNavigation";
import type { TurnDispatch } from "./useTurnDispatch";
import type { TimelineEntries } from "./useTimelineEntries";
import type { DraftHero } from "./useDraftHero";
import type { ThreadProviderState } from "./useThreadProvider";
import type { ThreadWorkspace } from "./useThreadWorkspace";
import type { TimelineScroll } from "./useTimelineScroll";
import type { EditFromHere } from "./useEditFromHere";
import type { ExpandedImageState } from "./useExpandedImage";
import type { SendTextTurn } from "./useSendTextTurn";
import type { OpenTurnDiff } from "./useOpenTurnDiff";

const EMPTY_PROVIDER_SKILLS: ServerProvider["skills"] = [];

/** The transcript, and the pill that jumps back to its live end. */
export function ChatMessages({
  route,
  prefs,
  composer,
  overlay,
  thread,
  navigation,
  dispatch,
  timeline,
  hero,
  provider,
  workspace,
  scroll,
  edit,
  image,
  textTurn,
  turnDiff,
  activeThread,
}: {
  route: ThreadSource;
  prefs: ChatPreferences;
  composer: ComposerHandles;
  overlay: ComposerOverlayState;
  thread: ActiveThreadState;
  navigation: ThreadNavigation;
  dispatch: TurnDispatch;
  timeline: TimelineEntries;
  hero: DraftHero;
  provider: ThreadProviderState;
  workspace: ThreadWorkspace;
  scroll: TimelineScroll;
  edit: EditFromHere;
  image: ExpandedImageState;
  textTurn: SendTextTurn;
  turnDiff: OpenTurnDiff;
  activeThread: Thread;
}) {
  const { routeThreadKey, threadDetailLoading, composerDraftTarget } = route;
  const { resolvedTheme, timestampFormat } = prefs;
  const { insertIntoComposer, focusComposer } = composer;
  const { composerOverlayHeight, composerDock } = overlay;
  const {
    activeLoopSessionId,
    activeProject,
    phase,
    activeThreadRef,
    latestTurnSettled,
    activeLatestTurn,
  } = thread;
  const { sessionBranches, openLoopSession } = navigation;
  const { isWorking, activeWorkStartedAt, isRevertingCheckpoint } = dispatch;
  const { timelineEntries, turnDiffSummaryByAssistantMessageId, revertTurnCountByUserMessageId } =
    timeline;
  const { isDraftHeroState } = hero;
  const { activeProviderStatus, hasTimelineTopBanner, timelineAgent, timelineAgentsByInstance } =
    provider;
  const { gitCwd, activeWorkspaceRoot } = workspace;
  const {
    timelineContainerRef,
    onTimelineWheel,
    onTimelinePointerDown,
    legendListRef,
    timelineAnchorMessageId,
    onTimelineAnchorReady,
    onTimelineAnchorSizeChanged,
    onIsAtEndChange,
    followsLiveEnd,
    cancelTimelineLiveFollowForUserNavigation,
    showScrollToBottom,
    scrollToEnd,
  } = scroll;
  const { onRevertUserMessage } = edit;
  const { onExpandTimelineImage } = image;
  const { onSubmitUi } = textTurn;
  const { onOpenTurnDiff } = turnDiff;
  return (
    <div
      ref={timelineContainerRef}
      className="relative flex min-h-0 flex-1 flex-col"
      onWheel={onTimelineWheel}
      onTouchMove={onTimelineWheel}
      onPointerDown={onTimelinePointerDown}
    >
      {/* Messages — LegendList handles virtualization and scrolling internally */}
      <BranchProvider
        sessionId={activeLoopSessionId}
        cwd={activeProject?.workspaceRoot}
        branches={sessionBranches}
        running={phase === "running"}
        onOpenSession={openLoopSession}
      >
        <ArtifactThreadContext value={activeThreadRef}>
          <GenUiSubmitContext value={onSubmitUi}>
            <MessagesTimeline
              key={activeThread.id}
              isWorking={isWorking}
              activeTurnInProgress={isWorking || !latestTurnSettled}
              activeTurnStartedAt={activeWorkStartedAt}
              listRef={legendListRef}
              timelineEntries={timelineEntries}
              latestTurn={activeLatestTurn}
              runningTurnId={
                activeThread.session?.status === "running"
                  ? activeThread.session.activeTurnId
                  : null
              }
              turnDiffSummaryByAssistantMessageId={turnDiffSummaryByAssistantMessageId}
              activeThreadEnvironmentId={activeThread.environmentId}
              routeThreadKey={routeThreadKey}
              onOpenTurnDiff={onOpenTurnDiff}
              revertTurnCountByUserMessageId={revertTurnCountByUserMessageId}
              onRevertUserMessage={onRevertUserMessage}
              isRevertingCheckpoint={isRevertingCheckpoint}
              onImageExpand={onExpandTimelineImage}
              markdownCwd={gitCwd ?? undefined}
              resolvedTheme={resolvedTheme}
              timestampFormat={timestampFormat}
              workspaceRoot={activeWorkspaceRoot}
              skills={activeProviderStatus?.skills ?? EMPTY_PROVIDER_SKILLS}
              anchorMessageId={timelineAnchorMessageId}
              onAnchorReady={onTimelineAnchorReady}
              onAnchorSizeChanged={onTimelineAnchorSizeChanged}
              contentInsetEndAdjustment={composerOverlayHeight}
              onIsAtEndChange={onIsAtEndChange}
              followsLiveEnd={followsLiveEnd}
              onManualNavigation={cancelTimelineLiveFollowForUserNavigation}
              hideEmptyPlaceholder={isDraftHeroState || threadDetailLoading}
              composerDock={composerDock}
              emptyThreadStart={
                isDraftHeroState && activeProject ? (
                  <NewThreadStart draft={composerDraftTarget} onInsert={insertIntoComposer} />
                ) : null
              }
              onFocusInput={focusComposer}
              topFadeEnabled={!hasTimelineTopBanner}
              agent={timelineAgent}
              agentsByInstance={timelineAgentsByInstance}
            />
          </GenUiSubmitContext>
        </ArtifactThreadContext>
      </BranchProvider>

      {/* scroll to end pill — shown when user has scrolled away from the live edge */}
      {showScrollToBottom && (
        <div
          className="pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 justify-center py-1.5"
          style={{ bottom: composerOverlayHeight + 4 }}
        >
          <button
            type="button"
            aria-label="Scroll to end"
            title="Scroll to end"
            onClick={() => scrollToEnd(true)}
            className="chat-composer-glass pointer-events-auto flex items-center gap-1.5 rounded-full border border-border/60 px-3 py-1 text-muted-foreground text-xs shadow-sm transition-colors hover:border-border hover:text-foreground hover:cursor-pointer"
          >
            <ChevronDownIcon className="size-3.5" />
            Scroll to end
          </button>
        </div>
      )}
    </div>
  );
}
