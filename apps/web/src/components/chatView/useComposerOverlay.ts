import { useState, useLayoutEffect } from "react";

/** The composer's DOM slots, and the height it takes over the bottom of the timeline. */
export function useComposerOverlay() {
  const [composerOverlayElement, setComposerOverlayElement] = useState<HTMLDivElement | null>(null);
  const [composerOverlayHeight, setComposerOverlayHeight] = useState(0);
  const [composerToolbarSlot, setComposerToolbarSlot] = useState<HTMLDivElement | null>(null);
  // The input's element: ChatView portals the input row into it and the
  // timeline moves it in as the conversation's last row (ComposerDockSlot).
  const [composerDock] = useState<HTMLDivElement | null>(() =>
    typeof document === "undefined" ? null : document.createElement("div"),
  );

  useLayoutEffect(() => {
    if (!composerOverlayElement) return;

    const updateHeight = () => {
      const nextHeight = Math.ceil(composerOverlayElement.getBoundingClientRect().height);
      if (nextHeight <= 0) return;
      setComposerOverlayHeight((currentHeight) =>
        currentHeight === nextHeight ? currentHeight : nextHeight,
      );
    };

    updateHeight();
    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(updateHeight);
    observer.observe(composerOverlayElement);
    return () => observer.disconnect();
  }, [composerOverlayElement]);

  return {
    composerOverlayElement,
    setComposerOverlayElement,
    composerOverlayHeight,
    composerToolbarSlot,
    setComposerToolbarSlot,
    composerDock,
  };
}

export type ComposerOverlayState = ReturnType<typeof useComposerOverlay>;
