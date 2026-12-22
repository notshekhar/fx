import { VirtualizedFile } from "@pierre/diffs";
import { useCallback, useState } from "react";
import { resolveCenteredFileLineScrollTop } from "../fileLineReveal";
import { updateFileLinkReveal } from "./fileLinkReveal";
import type { FilePostRender } from "./types";

function clampFileLine(contents: string, requestedLine: number): number {
  let lineCount = 1;
  for (let index = 0; index < contents.length; index += 1) {
    const character = contents.charCodeAt(index);
    if (character === 10) {
      lineCount += 1;
    } else if (character === 13) {
      lineCount += 1;
      if (contents.charCodeAt(index + 1) === 10) index += 1;
    }
  }
  return Math.min(Math.max(1, requestedLine), lineCount);
}

/**
 * Frames to keep retrying while the file contents or line metrics are not
 * available yet (fresh mounts hydrate asynchronously).
 */
const REVEAL_MAX_ATTEMPTS = 30;
/**
 * After scrolling to the target, hold it for a short window so late
 * programmatic scroll resets (editable-editor focus and state restoration)
 * cannot silently snap the file back to the top. Real user input cancels the
 * guard immediately.
 */
const REVEAL_GUARD_FRAMES = 20;
const REVEAL_GUARD_TOLERANCE_PX = 2;

interface FileRevealState {
  frameId: number | null;
  cancelGuard: (() => void) | null;
  handledRequestId: number | null;
  latestRequestId: number | null;
}

/** The file on screen, and the element that scrolls it. */
interface RevealSurface {
  readonly fileContainer: HTMLElement;
  readonly scrollContainer: HTMLElement;
  readonly instance: VirtualizedFile<unknown>;
}

interface RevealRequest {
  readonly id: number;
  readonly line: number;
}

function cancelPendingReveal(state: FileRevealState): void {
  if (state.frameId !== null) {
    cancelAnimationFrame(state.frameId);
    state.frameId = null;
  }
  state.cancelGuard?.();
}

function resolveScrollTarget(
  { fileContainer, scrollContainer, instance }: RevealSurface,
  line: number,
): number | null {
  const linePosition = instance.getLinePosition(line);
  if (!linePosition) return null;

  const scrollContainerRect = scrollContainer.getBoundingClientRect();
  const fileTop =
    scrollContainer.scrollTop +
    fileContainer.getBoundingClientRect().top -
    scrollContainerRect.top;
  const root = fileContainer.shadowRoot ?? fileContainer;
  const renderedLineElement = root.querySelector<HTMLElement>(`[data-line="${line}"]`);
  const renderedLineRect = renderedLineElement?.getBoundingClientRect();

  return resolveCenteredFileLineScrollTop({
    scrollTop: scrollContainer.scrollTop,
    scrollHeight: scrollContainer.scrollHeight,
    viewportTop: scrollContainerRect.top,
    viewportHeight: scrollContainer.clientHeight,
    fileTop,
    estimatedLine: linePosition,
    ...(renderedLineRect && renderedLineRect.height > 0
      ? {
          renderedLine: {
            top: renderedLineRect.top,
            height: renderedLineRect.height,
          },
        }
      : {}),
  });
}

function guardScrollTarget(state: FileRevealState, surface: RevealSurface, line: number): void {
  const { scrollContainer } = surface;
  let framesLeft = REVEAL_GUARD_FRAMES;
  let guardFrameId: number | null = null;
  const cancelGuard = () => {
    if (guardFrameId !== null) {
      cancelAnimationFrame(guardFrameId);
      guardFrameId = null;
    }
    scrollContainer.removeEventListener("wheel", cancelGuard);
    scrollContainer.removeEventListener("touchstart", cancelGuard);
    scrollContainer.removeEventListener("pointerdown", cancelGuard, true);
    window.removeEventListener("keydown", cancelGuard, true);
    if (state.cancelGuard === cancelGuard) state.cancelGuard = null;
  };
  scrollContainer.addEventListener("wheel", cancelGuard, { passive: true });
  scrollContainer.addEventListener("touchstart", cancelGuard, { passive: true });
  // Pierre stops gutter pointer events from bubbling. Listen in capture
  // so starting a comment cancels the reveal guard before the row expands.
  scrollContainer.addEventListener("pointerdown", cancelGuard, {
    passive: true,
    capture: true,
  });
  window.addEventListener("keydown", cancelGuard, true);
  const holdTarget = () => {
    guardFrameId = null;
    framesLeft -= 1;
    if (framesLeft <= 0 || !scrollContainer.isConnected) {
      cancelGuard();
      return;
    }
    const targetTop = resolveScrollTarget(surface, line);
    if (
      targetTop !== null &&
      Math.abs(scrollContainer.scrollTop - targetTop) > REVEAL_GUARD_TOLERANCE_PX
    ) {
      scrollContainer.scrollTop = targetTop;
    }
    guardFrameId = requestAnimationFrame(holdTarget);
  };
  guardFrameId = requestAnimationFrame(holdTarget);
  state.cancelGuard = cancelGuard;
}

function scheduleReveal(
  state: FileRevealState,
  surface: RevealSurface,
  request: RevealRequest,
  attempt: number,
): void {
  const { fileContainer, scrollContainer, instance } = surface;
  state.frameId = requestAnimationFrame(() => {
    state.frameId = null;
    if (state.latestRequestId !== request.id || !fileContainer.isConnected) {
      return;
    }

    // Contents and line metrics can lag the first post-render on fresh
    // mounts; clamping against missing contents would scroll to line 1
    // and wrongly mark the request handled.
    const currentContents = instance.file?.contents;
    const line =
      currentContents === undefined ? null : clampFileLine(currentContents, request.line);
    const targetTop = line === null ? null : resolveScrollTarget(surface, line);
    if (line === null || targetTop === null) {
      if (attempt < REVEAL_MAX_ATTEMPTS) scheduleReveal(state, surface, request, attempt + 1);
      return;
    }
    updateFileLinkReveal(fileContainer, line);

    scrollContainer.scrollTop = targetTop;
    state.handledRequestId = request.id;
    guardScrollTarget(state, surface, line);
  });
}

/** Scrolls a file to the line its link names, once per request, and marks that line. */
export function useFileLineReveal(
  relativePath: string | null,
  revealLine: number | null,
  revealRequestId: number,
): FilePostRender {
  const [revealStatesByPath] = useState(() => new Map<string, FileRevealState>());

  return useCallback<FilePostRender>(
    (fileContainer, instance, phase) => {
      if (relativePath === null) return;

      const existingState = revealStatesByPath.get(relativePath);
      const state: FileRevealState = existingState ?? {
        frameId: null,
        cancelGuard: null,
        handledRequestId: null,
        latestRequestId: null,
      };
      if (!existingState) revealStatesByPath.set(relativePath, state);

      if (phase === "unmount") {
        cancelPendingReveal(state);
        return;
      }

      const contents = instance.file?.contents;
      const targetLine =
        revealLine === null || contents === undefined ? null : clampFileLine(contents, revealLine);
      updateFileLinkReveal(fileContainer, targetLine);

      if (!(instance instanceof VirtualizedFile)) return;

      if (state.latestRequestId !== revealRequestId) {
        cancelPendingReveal(state);
        state.latestRequestId = revealRequestId;
        state.handledRequestId = null;
      }

      if (revealLine === null) {
        fileContainer.style.minHeight = "";
        return;
      }

      const scrollContainer = fileContainer.closest<HTMLElement>(".file-preview-virtualizer");
      if (!scrollContainer) return;
      fileContainer.style.minHeight = `${Math.ceil(
        Math.max(instance.height, scrollContainer.clientHeight),
      )}px`;

      if (state.handledRequestId === revealRequestId || state.frameId !== null) {
        return;
      }

      const surface = { fileContainer, scrollContainer, instance };
      scheduleReveal(state, surface, { id: revealRequestId, line: revealLine }, 0);
    },
    [revealStatesByPath, relativePath, revealLine, revealRequestId],
  );
}
