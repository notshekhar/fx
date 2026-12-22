import { type FocusEvent, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { isInsideComposerFloatingLayer } from "./floatingLayers";
import type { ComposerInputState } from "./useComposerInputState";

function cancelFrame(frameRef: RefObject<number | null>): void {
  if (frameRef.current === null) return;
  window.cancelAnimationFrame(frameRef.current);
  frameRef.current = null;
}

/** On a phone the composer is one line until it is tapped, and folds again after a send. */
export function useMobileComposer(
  forceExpandedOnMobile: boolean,
  { composerEditorRef }: ComposerInputState,
) {
  const isMobileViewport = useMediaQuery("max-sm");
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const isComposerCollapsedMobile =
    isMobileViewport && !forceExpandedOnMobile && !isComposerFocused;
  const composerSurfaceRef = useRef<HTMLDivElement>(null);
  const composerBlurFrameRef = useRef<number | null>(null);
  const mobileComposerExpandFrameRef = useRef<number | null>(null);
  const mobileComposerExpandReleaseFrameRef = useRef<number | null>(null);
  const mobileComposerExpandInFlightRef = useRef(false);

  const blurMobileComposerAfterSend = useCallback(() => {
    if (!isMobileViewport) return;
    cancelFrame(composerBlurFrameRef);
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement) {
      activeElement.blur();
    }
    setIsComposerFocused(false);
  }, [isMobileViewport]);

  const expandMobileComposer = useCallback(() => {
    cancelFrame(composerBlurFrameRef);
    cancelFrame(mobileComposerExpandFrameRef);
    cancelFrame(mobileComposerExpandReleaseFrameRef);
    mobileComposerExpandInFlightRef.current = true;
    setIsComposerFocused(true);
    mobileComposerExpandFrameRef.current = window.requestAnimationFrame(() => {
      mobileComposerExpandFrameRef.current = null;
      composerEditorRef.current?.focusAtEnd();
      mobileComposerExpandReleaseFrameRef.current = window.requestAnimationFrame(() => {
        mobileComposerExpandReleaseFrameRef.current = null;
        mobileComposerExpandInFlightRef.current = false;
      });
    });
  }, [composerEditorRef]);

  const onSurfaceFocusCapture = (event: FocusEvent<HTMLDivElement>) => {
    const activeElement = event.target;
    if (
      isComposerCollapsedMobile &&
      activeElement instanceof HTMLElement &&
      activeElement.closest('[data-chat-composer-collapsed-controls="true"]')
    ) {
      return;
    }
    cancelFrame(composerBlurFrameRef);
    setIsComposerFocused(true);
  };

  return {
    isMobileViewport,
    isComposerFocused,
    setIsComposerFocused,
    isComposerCollapsedMobile,
    composerSurfaceRef,
    composerBlurFrameRef,
    mobileComposerExpandFrameRef,
    mobileComposerExpandReleaseFrameRef,
    mobileComposerExpandInFlightRef,
    blurMobileComposerAfterSend,
    expandMobileComposer,
    onSurfaceFocusCapture,
  };
}

export type MobileComposer = ReturnType<typeof useMobileComposer>;

/**
 * Folds the composer once the focus has really left it; returns the check to
 * run on blur. Called last, so its frames are the last thing an unmount drops.
 */
export function useMobileComposerCollapse(mobile: MobileComposer): () => void {
  const {
    composerBlurFrameRef,
    composerSurfaceRef,
    isMobileViewport,
    mobileComposerExpandFrameRef,
    mobileComposerExpandInFlightRef,
    mobileComposerExpandReleaseFrameRef,
    setIsComposerFocused,
  } = mobile;
  const scheduleComposerCollapseCheck = useCallback(() => {
    if (!isMobileViewport) {
      return;
    }
    if (mobileComposerExpandInFlightRef.current) {
      return;
    }
    cancelFrame(composerBlurFrameRef);
    composerBlurFrameRef.current = window.requestAnimationFrame(() => {
      composerBlurFrameRef.current = null;
      if (mobileComposerExpandInFlightRef.current) {
        return;
      }
      const composerSurface = composerSurfaceRef.current;
      const activeElement = document.activeElement;
      if (activeElement instanceof Element && isInsideComposerFloatingLayer(activeElement)) {
        return;
      }
      if (
        composerSurface &&
        activeElement instanceof Node &&
        composerSurface.contains(activeElement)
      ) {
        return;
      }
      setIsComposerFocused(false);
    });
  }, [
    composerBlurFrameRef,
    composerSurfaceRef,
    isMobileViewport,
    mobileComposerExpandInFlightRef,
    setIsComposerFocused,
  ]);

  useEffect(() => {
    return () => {
      cancelFrame(composerBlurFrameRef);
      cancelFrame(mobileComposerExpandFrameRef);
      cancelFrame(mobileComposerExpandReleaseFrameRef);
    };
  }, [composerBlurFrameRef, mobileComposerExpandFrameRef, mobileComposerExpandReleaseFrameRef]);

  return scheduleComposerCollapseCheck;
}
