import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { ComposerBannerStack } from "../chat/ComposerBannerStack";
import { ThreadSyncStatusPill } from "../chat/ThreadSyncStatusPill";
import { READING_COLUMN } from "../chat/TimelineGutter";
import { ComposerQueuedTurns } from "../chat/ComposerQueuedTurns";
import { MOBILE_COMPOSER_VIEW_TRANSITION_NAME } from "../chat/draftHeroTransition";
import type { ThreadSource } from "./useThreadSource";
import type { ComposerOverlayState } from "./useComposerOverlay";
import type { ThreadEnvironmentState } from "./useThreadEnvironment";
import type { OptimisticMessages } from "./useOptimisticMessages";
import type { DraftHero } from "./useDraftHero";
import type { ComposerBanners } from "./useComposerBanners";

/** What floats over the bottom of the timeline: banners, queued turns, and the composer. */
export function ComposerOverlay({
  route,
  overlay,
  environment,
  optimistic,
  hero,
  banners,
  forceExpandedMobileComposer,
  children,
  footerSlots,
}: {
  route: ThreadSource;
  overlay: ComposerOverlayState;
  environment: ThreadEnvironmentState;
  optimistic: OptimisticMessages;
  hero: DraftHero;
  banners: ComposerBanners;
  forceExpandedMobileComposer: boolean;
  children: ReactNode;
  footerSlots: ReactNode;
}) {
  const { threadSyncPhase } = route;
  const { setComposerOverlayElement } = overlay;
  const { activeEnvironmentUnavailable } = environment;
  const { queuedTurnsForThisThread, cancelQueuedTurn, sendQueuedTurnEarly } = optimistic;
  const { attachDraftHeroTransitionGroupRef, attachDraftHeroComposerAnchorRef } = hero;
  const { composerBannerItems } = banners;
  return (
    <div
      ref={setComposerOverlayElement}
      data-chat-composer-overlay="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20"
    >
      <div ref={attachDraftHeroTransitionGroupRef} className="w-full">
        <div className="pointer-events-auto relative z-10">
          <div>
            <ComposerBannerStack className="relative z-0" items={composerBannerItems} />
            {threadSyncPhase && !activeEnvironmentUnavailable ? (
              <ThreadSyncStatusPill phase={threadSyncPhase} />
            ) : null}
            <div
              className={cn(READING_COLUMN.className, "relative z-0")}
              style={READING_COLUMN.style}
            >
              <ComposerQueuedTurns
                turns={queuedTurnsForThisThread}
                onCancel={cancelQueuedTurn}
                onSendNow={sendQueuedTurnEarly}
              />
            </div>
          </div>
          <div
            className="relative"
            style={
              forceExpandedMobileComposer
                ? { viewTransitionName: MOBILE_COMPOSER_VIEW_TRANSITION_NAME }
                : undefined
            }
          >
            <div className="relative w-full">
              <div className="relative z-10 w-full">
                <div ref={attachDraftHeroComposerAnchorRef} className="relative z-10">
                  {children}
                </div>
              </div>
              {footerSlots}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
