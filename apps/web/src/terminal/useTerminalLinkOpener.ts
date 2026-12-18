import { useAtomValue } from "@effect/atom-react";
import type { ScopedThreadRef } from "@loop/contracts";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { useCallback } from "react";

import { openUrlInPreview } from "~/browser/openFileInPreview";
import { useOpenInPreferredEditor } from "~/editorPreferences";
import { readLocalApi } from "~/localApi";
import { isPreviewSupportedInRuntime } from "~/previewStateStore";
import { previewEnvironment } from "~/state/preview";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

import { isTerminalLinkActivation, resolvePathLinkTarget } from "./links";

const isWebUrl = (text: string) => /^https?:\/\//u.test(text);

function failureMessage(result: Parameters<typeof squashAtomCommandFailure>[0], fallback: string) {
  const error = squashAtomCommandFailure(result);
  return error instanceof Error ? error.message : fallback;
}

/**
 * What a ⌘-click (Ctrl-click off macOS) on a terminal link does.
 *
 * A web link opens in the app's own browser panel, as links in the chat do,
 * and falls back to the system browser; a path opens in the preferred editor,
 * resolved against the terminal's folder. A failure comes back as a sentence
 * for the terminal to print rather than vanishing.
 */
export function useTerminalLinkOpener(input: {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly report: (message: string) => void;
}) {
  const { threadRef, cwd, report } = input;
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(threadRef.environmentId));
  const openInPreferredEditor = useOpenInPreferredEditor(
    threadRef.environmentId,
    serverConfig?.availableEditors ?? [],
  );
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });

  const openUrl = useCallback(
    async (url: string) => {
      const localApi = readLocalApi();
      const openExternally = () =>
        localApi
          ? localApi.shell.openExternal(url).catch(() => report("Unable to open link"))
          : report("Opening links is unavailable in this browser.");
      if (!isPreviewSupportedInRuntime()) return openExternally();
      const result = await openUrlInPreview({ threadRef, url, openPreview });
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) await openExternally();
    },
    [openPreview, report, threadRef],
  );

  const openPath = useCallback(
    async (text: string) => {
      const result = await openInPreferredEditor(resolvePathLinkTarget(text, cwd));
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
      report(failureMessage(result, "Unable to open path"));
    },
    [cwd, openInPreferredEditor, report],
  );

  return useCallback(
    (text: string, event: MouseEvent) => {
      if (!isTerminalLinkActivation(event)) return;
      void (isWebUrl(text) ? openUrl(text) : openPath(text));
    },
    [openPath, openUrl],
  );
}
