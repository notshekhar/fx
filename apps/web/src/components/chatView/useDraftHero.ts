import { flushSync } from "react-dom";
import { runMobileComposerTransition } from "../chat/draftHeroTransition";
import { useState, useRef, useLayoutEffect } from "react";
import type { ActiveThreadState } from "./useActiveThread";
import type { TurnDispatch } from "./useTurnDispatch";
import type { TimelineEntries } from "./useTimelineEntries";

function useDraftHeroLayoutTransition(isDraftHeroState: boolean) {
  const transitionGroupRef = useRef<HTMLDivElement | null>(null);
  const composerAnchorRef = useRef<HTMLDivElement | null>(null);
  const previousStateRef = useRef(isDraftHeroState);
  const previousComposerRectRef = useRef<DOMRect | null>(null);
  const animationRef = useRef<Animation | null>(null);
  const attachTransitionGroupRef = (element: HTMLDivElement | null) => {
    transitionGroupRef.current = element;
  };
  const attachComposerAnchorRef = (element: HTMLDivElement | null) => {
    composerAnchorRef.current = element;
  };
  const captureComposerRect = () => {
    previousComposerRectRef.current = composerAnchorRef.current?.getBoundingClientRect() ?? null;
  };

  useLayoutEffect(() => {
    const nextComposerRect = composerAnchorRef.current?.getBoundingClientRect() ?? null;

    // No slide: the input is drawn where it belongs in the frame the layout
    // changes. Animating it there (the draft hero hand-off) read as flicker.
    animationRef.current?.cancel();
    animationRef.current = null;

    previousStateRef.current = isDraftHeroState;
    previousComposerRectRef.current = nextComposerRect;
  }, [isDraftHeroState]);

  return [attachTransitionGroupRef, attachComposerAnchorRef, captureComposerRect] as const;
}

/** The empty new-thread screen, and docking its composer when the first message goes. */
export function useDraftHero({
  thread,
  dispatch,
  timeline,
}: {
  thread: ActiveThreadState;
  dispatch: TurnDispatch;
  timeline: TimelineEntries;
}) {
  const { activeThreadKey, isLocalDraftThread } = thread;
  const { isWorking } = dispatch;
  const { timelineEntries } = timeline;
  const [dockedDraftHeroThreadKey, setDockedDraftHeroThreadKey] = useState<string | null>(null);
  const draftHeroDockRequested =
    activeThreadKey !== null && dockedDraftHeroThreadKey === activeThreadKey;
  const isDraftHeroState =
    isLocalDraftThread && timelineEntries.length === 0 && !isWorking && !draftHeroDockRequested;
  const [
    attachDraftHeroTransitionGroupRef,
    attachDraftHeroComposerAnchorRef,
    captureDraftHeroComposerRect,
  ] = useDraftHeroLayoutTransition(isDraftHeroState);

  /** Moves the composer to the bottom, and resolves once it has been drawn there. */
  const dockDraftHero = async (threadKey: string) => {
    let resolveDockStarted: (() => void) | undefined;
    const dockStarted = new Promise<void>((resolve) => {
      resolveDockStarted = resolve;
    });
    const dockTransition = runMobileComposerTransition(() => {
      flushSync(() => {
        captureDraftHeroComposerRect();
        setDockedDraftHeroThreadKey(threadKey);
      });
      resolveDockStarted?.();
    });
    void dockTransition.catch(() => resolveDockStarted?.());
    await dockStarted;
  };
  const undockDraftHero = () => {
    setDockedDraftHeroThreadKey((currentThreadKey) =>
      currentThreadKey === activeThreadKey ? null : currentThreadKey,
    );
  };

  return {
    dockDraftHero,
    undockDraftHero,
    isDraftHeroState,
    attachDraftHeroTransitionGroupRef,
    attachDraftHeroComposerAnchorRef,
  };
}

export type DraftHero = ReturnType<typeof useDraftHero>;
