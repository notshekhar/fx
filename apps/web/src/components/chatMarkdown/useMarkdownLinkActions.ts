import type { ScopedThreadRef } from "@loop/contracts";
import { isAtomCommandInterrupted } from "@loop/runtime/state/runtime";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";
import { type MouseEvent as ReactMouseEvent, useCallback } from "react";
import { resolveExternalWebLinkHost } from "../chat/externalLinkContextMenu";
import { readLocalApi } from "../../localApi";
import { previewEnvironment } from "../../state/preview";
import { useAtomCommand } from "../../state/use-atom-command";
import { isPreviewSupportedInRuntime } from "../../previewStateStore";
import {
  openFileInPreview,
  openUrlInPreview,
  BrowserPreviewUnavailableError,
} from "../../browser/openFileInPreview";
import { reportMarkdownActionFailure } from "./actionFailure";
import { isPlainClick } from "./linkClick";

function threadUnavailable() {
  return Promise.resolve(
    AsyncResult.failure<void, BrowserPreviewUnavailableError>(
      Cause.fail(
        new BrowserPreviewUnavailableError({
          message: "Thread context is unavailable.",
        }),
      ),
    ),
  );
}

/** Opening a message's links in the app's own browser panel. */
export function useMarkdownLinkActions(threadRef: ScopedThreadRef | undefined) {
  const openPreview = useAtomCommand(previewEnvironment.open, {
    reportFailure: false,
  });
  const openExternalLinkInPreview = useCallback(
    (url: string) =>
      threadRef ? openUrlInPreview({ threadRef, url, openPreview }) : threadUnavailable(),
    [openPreview, threadRef],
  );
  // In the desktop app a web link belongs in the app's own browser panel, not
  // in a different application: the panel is right there, it keeps the page
  // next to the conversation that produced it, and `target="_blank"` means the
  // shell hands the URL to the system browser and the window never comes back.
  //
  // A modified or middle click keeps the old behaviour, so "open this somewhere
  // I can keep it" is still one gesture away; the context menu offers it by
  // name as well. Links inside a ```spec UI come through here too.
  const followWebLink = useCallback(
    (event: ReactMouseEvent<HTMLAnchorElement>, href: string) => {
      if (!threadRef || !isPreviewSupportedInRuntime() || !resolveExternalWebLinkHost(href)) return;
      if (!isPlainClick(event)) return;
      event.preventDefault();
      void (async () => {
        const result = await openExternalLinkInPreview(href);
        if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
        reportMarkdownActionFailure({ operation: "open-link-in-preview", target: href }, result.cause);
        // The click still has to go somewhere.
        void readLocalApi()?.shell.openExternal(href);
      })();
    },
    [openExternalLinkInPreview, threadRef],
  );
  const openMarkdownFileInPreview = useCallback(
    (path: string) =>
      threadRef
        ? openFileInPreview({ threadRef, filePath: path, openPreview })
        : threadUnavailable(),
    [openPreview, threadRef],
  );
  return { openExternalLinkInPreview, followWebLink, openMarkdownFileInPreview };
}

export type MarkdownLinkActions = ReturnType<typeof useMarkdownLinkActions>;
