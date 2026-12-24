import { useChatViewCommands, useComposerDraftActions } from "../hooks/useChatViewCommands";
import { cn } from "~/lib/utils";
import { DiffWorkerPoolProvider } from "./DiffWorkerPoolProvider";
import { NoActiveThreadState } from "./NoActiveThreadState";
import { ExpandedImageDialog } from "./chat/ExpandedImageDialog";
import { ProviderStatusBanner } from "./chat/ProviderStatusBanner";
import { ThreadErrorBanner } from "./chat/ThreadErrorBanner";
import { ChatDialogs } from "./chatView/ChatDialogs";
import { ChatInput } from "./chatView/ChatInput";
import { ChatMessages } from "./chatView/ChatMessages";
import { ChatPanelControls } from "./chatView/ChatPanelControls";
import { ChatViewHeader } from "./chatView/ChatViewHeader";
import { ComposerFooterSlots } from "./chatView/ComposerFooterSlots";
import { ComposerOverlay } from "./chatView/ComposerOverlay";
import { RightPanelHost } from "./chatView/RightPanelHost";
import { useActiveThread } from "./chatView/useActiveThread";
import { useAttachmentPreviews } from "./chatView/useAttachmentPreviews";
import { useBranchMismatch } from "./chatView/useBranchMismatch";
import { useChatPreferences } from "./chatView/useChatPreferences";
import { rightPanelCommands } from "./chatView/rightPanelCommands";
import { useChatShortcuts } from "./chatView/useChatShortcuts";
import { useCloseRightPanelSurfaces } from "./chatView/useCloseRightPanelSurfaces";
import { useComposerBanners } from "./chatView/useComposerBanners";
import { useComposerContent } from "./chatView/useComposerContent";
import { useComposerHandles, useFocusComposerOnThreadChange } from "./chatView/useComposerHandles";
import { useComposerOverlay } from "./chatView/useComposerOverlay";
import { useDraftHero } from "./chatView/useDraftHero";
import { useEditFromHere } from "./chatView/useEditFromHere";
import { useExpandedImage } from "./chatView/useExpandedImage";
import { useFileSurfaces } from "./chatView/useFileSurfaces";
import { useImplementPlan } from "./chatView/useImplementPlan";
import { useInterruptTurn } from "./chatView/useInterruptTurn";
import { useMarkThreadVisited } from "./chatView/useMarkThreadVisited";
import { useModelSelection } from "./chatView/useModelSelection";
import { useOpenTurnDiff } from "./chatView/useOpenTurnDiff";
import { useOptimisticMessages } from "./chatView/useOptimisticMessages";
import { useParkedThread } from "./chatView/useParkedThread";
import { usePendingResponses } from "./chatView/usePendingResponses";
import { usePersistThreadSettings } from "./chatView/usePersistThreadSettings";
import { usePlanSurfaceSync } from "./chatView/usePlanSurfaceSync";
import { usePullRequestCheckout } from "./chatView/usePullRequestCheckout";
import { useRightPanelState } from "./chatView/useRightPanelState";
import { useRightPanelSurfaces } from "./chatView/useRightPanelSurfaces";
import { useRunCommand } from "./chatView/useRunCommand";
import { useSendMessage } from "./chatView/useSendMessage";
import { useSendTextTurn } from "./chatView/useSendTextTurn";
import { useSettleOptimisticMessages } from "./chatView/useSettleOptimisticMessages";
import { useSystemBanners } from "./chatView/useSystemBanners";
import { useThreadActivity } from "./chatView/useThreadActivity";
import { useThreadCheckout } from "./chatView/useThreadCheckout";
import { useThreadEnvironment } from "./chatView/useThreadEnvironment";
import { useThreadErrors } from "./chatView/useThreadErrors";
import { useThreadNavigation } from "./chatView/useThreadNavigation";
import { useThreadPlan } from "./chatView/useThreadPlan";
import { useThreadProvider } from "./chatView/useThreadProvider";
import { type ChatViewProps, useThreadSource } from "./chatView/useThreadSource";
import { useThreadWorkspace } from "./chatView/useThreadWorkspace";
import { useTimelineEntries } from "./chatView/useTimelineEntries";
import { useTimelineScroll } from "./chatView/useTimelineScroll";
import { useTurnDispatch } from "./chatView/useTurnDispatch";
import { ThreadPreviewMiniPlayer } from "./preview/ThreadPreviewMiniPlayer";

/**
 * The chat page: it wires hooks and pieces together, and holds no logic of its
 * own. New behaviour goes into the `chatView/` file for its job, or a new one.
 *
 * The hooks run in a fixed order: each takes what the ones above it return, and
 * their effects fire in that order too.
 */
function ChatViewContent(props: ChatViewProps) {
  const {
    onDiffPanelOpen,
    reserveTitleBarControlInset = true,
    forceExpandedMobileComposer = false,
  } = props;
  const commands = useChatViewCommands();
  const drafts = useComposerDraftActions();
  const route = useThreadSource(props);
  const prefs = useChatPreferences({ route });
  const composer = useComposerHandles();
  const errors = useThreadErrors({ route });
  const overlay = useComposerOverlay();
  const thread = useActiveThread({ route, errors });
  const environment = useThreadEnvironment({ thread });
  const panel = useRightPanelState({ route, thread });
  useMarkThreadVisited({ route });
  const navigation = useThreadNavigation({ drafts, thread });
  const activity = useThreadActivity({ thread });
  const plan = useThreadPlan({ thread, panel, activity });
  const dispatch = useTurnDispatch({ thread, activity });
  const optimistic = useOptimisticMessages({ thread });
  const previews = useAttachmentPreviews({ route, thread });
  const timeline = useTimelineEntries({ thread, activity, optimistic, previews });
  const hero = useDraftHero({ thread, dispatch, timeline });
  const provider = useThreadProvider({ route, thread, environment });
  const workspace = useThreadWorkspace({ route, thread });
  const pending = usePendingResponses({ commands, route, composer, errors, thread, activity });
  const surfaces = useRightPanelSurfaces({
    commands,
    route,
    thread,
    panel,
    plan,
    workspace,
    onDiffPanelOpen,
  });
  const closers = useCloseRightPanelSurfaces({ commands, thread, panel, plan, surfaces });
  const files = useFileSurfaces({ thread });
  const pullRequest = usePullRequestCheckout({ drafts, route, prefs, thread, navigation });
  const scroll = useTimelineScroll({ overlay, thread, timeline });
  usePlanSurfaceSync({ prefs, thread, panel, plan });
  const edit = useEditFromHere({
    commands,
    drafts,
    route,
    errors,
    thread,
    environment,
    dispatch,
    timeline,
  });
  useFocusComposerOnThreadChange({ composer, thread });
  const image = useExpandedImage();
  useSettleOptimisticMessages({ route, thread, dispatch, optimistic, previews, image });
  const checkout = useThreadCheckout({ drafts, route, prefs, composer, thread, workspace });
  const parked = useParkedThread({ thread, environment, workspace });
  const mismatch = useBranchMismatch({ commands, route, composer, thread, workspace, checkout });
  const systemBanners = useSystemBanners({ thread, environment, navigation });
  const banners = useComposerBanners({ thread, parked, mismatch, systemBanners });
  useChatShortcuts({ prefs, composer, thread, surfaces, panelCommands: rightPanelCommands({ thread, panel, surfaces, closers }), scroll });
  const persist = usePersistThreadSettings({ commands, route });
  const textTurn = useSendTextTurn({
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
  });
  const content = useComposerContent({ drafts, route, composer });
  const runCommand = useRunCommand({
    composer,
    content,
    errors,
    thread,
    dispatch,
    hero,
    scroll,
    checkout,
    workspace,
  });
  const send = useSendMessage({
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
    runCommand,
  });
  const interrupt = useInterruptTurn({ composer, content, errors, thread, optimistic });
  const implement = useImplementPlan({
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
  });
  const model = useModelSelection({ drafts, prefs, composer, thread, environment, provider });
  const turnDiff = useOpenTurnDiff({ thread, onDiffPanelOpen });

  const { activeThread, activeThreadKey, activeThreadRef } = thread;
  // Empty state: no active thread
  if (!activeThread) {
    return <NoActiveThreadState />;
  }

  const {
    rightPanelOpen,
    rightPanelMaximized,
    shouldUsePlanSidebarSheet,
    activePreviewMiniPlayer,
  } = panel;
  const { composerOverlayHeight } = overlay;
  const { expandedImage, closeExpandedImage } = image;
  const panelControls = (
    <ChatPanelControls prefs={prefs} thread={thread} panel={panel} surfaces={surfaces} />
  );

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-background">
      {rightPanelOpen && !shouldUsePlanSidebarSheet ? panelControls : null}
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-col overflow-x-hidden",
          rightPanelMaximized ? "w-0 flex-none" : "flex-1",
        )}
        data-chat-column-maximized-away={rightPanelMaximized ? "true" : "false"}
      >
        <ChatViewHeader
          thread={thread}
          panel={panel}
          navigation={navigation}
          surfaces={surfaces}
          reserveTitleBarControlInset={reserveTitleBarControlInset}
          activeThread={activeThread}
          controls={panelControls}
        />

        {/* Main content area with optional plan sidebar */}
        <div className="flex min-h-0 min-w-0 flex-1">
          {/* Chat column */}
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Errors float as a snackbar above the footer; they never move the layout. */}
            <ThreadErrorBanner
              error={thread.threadError ?? null}
              threadKey={route.routeThreadKey}
              bottomInset={composerOverlayHeight}
            />
            {/* Provider status overlays the timeline without changing its content height. */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20">
              <ProviderStatusBanner
                status={provider.visibleProviderStatus}
                onDismiss={() =>
                  provider.setDismissedProviderStatusBannerKey(provider.providerStatusBannerKey)
                }
              />
            </div>
            <ChatMessages
              route={route}
              prefs={prefs}
              composer={composer}
              overlay={overlay}
              thread={thread}
              navigation={navigation}
              dispatch={dispatch}
              timeline={timeline}
              hero={hero}
              provider={provider}
              workspace={workspace}
              scroll={scroll}
              edit={edit}
              image={image}
              textTurn={textTurn}
              turnDiff={turnDiff}
              activeThread={activeThread}
            />

            {/* Delta's bottom: the footer bar that holds every choice about
                the AI. The input row itself is portalled into the conversation
                as its last row (composerDock). */}
            <ComposerOverlay
              route={route}
              overlay={overlay}
              environment={environment}
              optimistic={optimistic}
              hero={hero}
              banners={banners}
              forceExpandedMobileComposer={forceExpandedMobileComposer}
              footerSlots={
                <ComposerFooterSlots
                  route={route}
                  composer={composer}
                  overlay={overlay}
                  thread={thread}
                  workspace={workspace}
                  pullRequest={pullRequest}
                  checkout={checkout}
                  activeThread={activeThread}
                />
              }
            >
              <ChatInput
                route={route}
                prefs={prefs}
                composer={composer}
                errors={errors}
                overlay={overlay}
                thread={thread}
                environment={environment}
                panel={panel}
                navigation={navigation}
                activity={activity}
                plan={plan}
                dispatch={dispatch}
                hero={hero}
                provider={provider}
                workspace={workspace}
                pending={pending}
                image={image}
                parked={parked}
                send={send}
                interrupt={interrupt}
                implement={implement}
                model={model}
                forceExpandedMobileComposer={forceExpandedMobileComposer}
                activeThread={activeThread}
              />
            </ComposerOverlay>

            {activeThreadRef && activePreviewMiniPlayer ? (
              <ThreadPreviewMiniPlayer
                key={`${activeThreadKey}:${activePreviewMiniPlayer.tabId}`}
                threadRef={activeThreadRef}
                tabId={activePreviewMiniPlayer.tabId}
                bottomInset={hero.isDraftHeroState ? 0 : composerOverlayHeight}
              />
            ) : null}

            <ChatDialogs
              thread={thread}
              dispatch={dispatch}
              pullRequest={pullRequest}
              edit={edit}
              checkout={checkout}
              mismatch={mismatch}
              activeThread={activeThread}
            />
          </div>
          {/* end chat column */}
        </div>
        {/* end horizontal flex container */}
      </div>

      <RightPanelHost
        route={route}
        prefs={prefs}
        thread={thread}
        panel={panel}
        plan={plan}
        workspace={workspace}
        surfaces={surfaces}
        closers={closers}
        files={files}
      />

      {expandedImage && (
        <ExpandedImageDialog
          key={`${expandedImage.images[expandedImage.index]?.src ?? "image"}:${expandedImage.index}`}
          preview={expandedImage}
          onClose={closeExpandedImage}
        />
      )}
    </div>
  );
}

export default function ChatView(props: ChatViewProps) {
  return (
    <DiffWorkerPoolProvider>
      <ChatViewContent {...props} />
    </DiffWorkerPoolProvider>
  );
}
