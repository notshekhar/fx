import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@loop/runtime/state/runtime";
import type { MouseEvent as ReactMouseEvent } from "react";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { readLocalApi } from "../../localApi";
import { type MarkdownActionFailureContext, reportMarkdownActionFailure } from "./actionFailure";

type OpenCommand = () => Promise<AtomCommandResult<unknown, unknown>>;

/** Opens a file somewhere, and says so when that did not work. */
export async function openFileLink(
  open: OpenCommand,
  context: MarkdownActionFailureContext,
  failureTitle: string,
): Promise<void> {
  const report = (cause: unknown, error: unknown) => {
    reportMarkdownActionFailure(context, cause);
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: failureTitle,
        description: error instanceof Error ? error.message : "An error occurred.",
      }),
    );
  };
  try {
    const result = await open();
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) {
      return;
    }
    report(result.cause, squashAtomCommandFailure(result));
  } catch (cause) {
    report(cause, cause);
  }
}

export function copyFileLinkPath(targetPath: string, value: string, title: string): void {
  if (typeof window === "undefined" || !navigator.clipboard?.writeText) {
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: `Failed to copy ${title.toLowerCase()}`,
        description: "Clipboard API unavailable.",
      }),
    );
    return;
  }

  void navigator.clipboard.writeText(value).then(
    () => {
      toastManager.add({
        type: "success",
        title: `${title} copied`,
        description: value,
      });
    },
    (error) => {
      reportMarkdownActionFailure(
        { operation: "copy-file-path", target: targetPath, copyTarget: title },
        error,
      );
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: `Failed to copy ${title.toLowerCase()}`,
          description: error instanceof Error ? error.message : "An error occurred.",
        }),
      );
    },
  );
}

export interface FileLinkMenuActions {
  readonly openInEditor: () => void;
  readonly openInBrowser: (() => void) | undefined;
}

export async function showFileLinkMenu(
  event: ReactMouseEvent<HTMLAnchorElement>,
  { targetPath, displayPath }: { targetPath: string; displayPath: string },
  { openInEditor, openInBrowser }: FileLinkMenuActions,
): Promise<void> {
  event.preventDefault();
  event.stopPropagation();

  const api = readLocalApi();
  if (!api) return;

  try {
    const clicked = await api.contextMenu.show(
      [
        { id: "open", label: "Open in editor" },
        ...(openInBrowser
          ? ([{ id: "open-in-browser", label: "Open in integrated browser" }] as const)
          : []),
        { id: "copy-relative", label: "Copy relative path" },
        { id: "copy-full", label: "Copy full path" },
      ] as const,
      { x: event.clientX, y: event.clientY },
    );

    if (clicked === "open") {
      openInEditor();
      return;
    }
    if (clicked === "open-in-browser") {
      openInBrowser?.();
      return;
    }
    if (clicked === "copy-relative") {
      copyFileLinkPath(targetPath, displayPath, "Relative path");
      return;
    }
    if (clicked === "copy-full") {
      copyFileLinkPath(targetPath, targetPath, "Full path");
    }
  } catch (cause) {
    reportMarkdownActionFailure(
      { operation: "show-file-context-menu", target: targetPath },
      cause,
    );
  }
}
