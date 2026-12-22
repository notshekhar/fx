import type { ScopedThreadRef, PreviewAnnotationPayload } from "@loop/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { useComposerDraftStore } from "~/composerDraftStore";
import { previewAnnotationScreenshotFile } from "~/lib/previewAnnotation";
import { previewBridge } from "../previewBridge";

function restoreFocus(previouslyFocused: HTMLElement | null) {
  if (
    previouslyFocused &&
    previouslyFocused.isConnected &&
    typeof previouslyFocused.focus === "function"
  ) {
    try {
      previouslyFocused.focus({ preventScroll: true });
    } catch {
      // Some elements throw on .focus() (detached iframes, etc.).
    }
  }
}

/** Hands a picked element to the thread's composer, with its screenshot as an image. */
function useAttachAnnotation(threadRef: ScopedThreadRef) {
  const addPreviewAnnotation = useComposerDraftStore((store) => store.addPreviewAnnotation);
  const addImage = useComposerDraftStore((store) => store.addImage);
  return useCallback(
    async (annotation: PreviewAnnotationPayload) => {
      addPreviewAnnotation(threadRef, annotation);
      const screenshotFile = await previewAnnotationScreenshotFile(annotation);
      if (screenshotFile && annotation.screenshot) {
        addImage(threadRef, {
          type: "image",
          id: annotation.id,
          name: screenshotFile.name,
          mimeType: screenshotFile.type,
          sizeBytes: screenshotFile.size,
          previewUrl: annotation.screenshot.dataUrl,
          file: screenshotFile,
        });
      }
    },
    [addImage, addPreviewAnnotation, threadRef],
  );
}

/** The "pick an element" mode: click something on the page to attach it to the composer. */
export function usePickElement(threadRef: ScopedThreadRef, runtimeTabId: string | null) {
  const [pickActive, setPickActive] = useState(false);
  const pickActiveRef = useRef(false);
  const isMountedRef = useRef(true);
  const attachAnnotation = useAttachAnnotation(threadRef);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handlePickElement = useCallback(() => {
    if (!previewBridge || !runtimeTabId) return;
    if (pickActiveRef.current) {
      void previewBridge.cancelPickElement(runtimeTabId).catch(() => undefined);
      return;
    }
    // Snapshot whatever the user was focused on (typically the chat
    // composer textarea or the chrome-row pick button) BEFORE main steals
    // focus into the guest webContents. We restore it when the pick
    // resolves so the user's typing context isn't lost — otherwise after
    // every pick they'd have to click back into the textarea.
    const previouslyFocused =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    pickActiveRef.current = true;
    setPickActive(true);
    void (async () => {
      try {
        const annotation = await previewBridge.pickElement(runtimeTabId);
        if (annotation) await attachAnnotation(annotation);
      } catch {
        // Picker failed (e.g. webview navigated). Treat as silent cancel.
      } finally {
        pickActiveRef.current = false;
        // Avoid `setState on unmounted component` if the panel/thread closed
        // while the pick was in flight.
        if (isMountedRef.current) setPickActive(false);
        // Best-effort: restore focus to whatever the user had before the
        // pick stole it into the guest webContents. Skip if the previously-
        // focused element was unmounted or is no longer focusable.
        restoreFocus(previouslyFocused);
      }
    })();
  }, [attachAnnotation, runtimeTabId]);

  // If the active tab changes mid-pick (close, thread switch, hot restart),
  // tell main to tear down the in-flight session AND reset our local toggle
  // state so the button doesn't get stuck pressed against a stale tab id.
  useEffect(() => {
    return () => {
      if (!pickActiveRef.current) return;
      pickActiveRef.current = false;
      if (previewBridge && runtimeTabId) {
        void previewBridge.cancelPickElement(runtimeTabId).catch(() => undefined);
      }
      if (isMountedRef.current) setPickActive(false);
    };
  }, [runtimeTabId]);

  return { pickActive, handlePickElement };
}
