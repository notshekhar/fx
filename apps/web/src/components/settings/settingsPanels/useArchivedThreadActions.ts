import { useCallback } from "react";
import type { ScopedThreadRef } from "@loop/contracts";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@loop/runtime/state/runtime";
import { useThreadActions } from "../../../hooks/useThreadActions";
import { readLocalApi } from "../../../localApi";
import { stackedThreadToast, toastManager } from "../../ui/toast";

function showArchiveError(title: string, error: unknown) {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: error instanceof Error ? error.message : "An error occurred.",
    }),
  );
}

/** Unarchive and delete, from the row's button or its context menu. */
export function useArchivedThreadActions(refreshArchivedThreads: () => void) {
  const { unarchiveThread, confirmAndDeleteThread } = useThreadActions();

  const unarchive = useCallback(
    async (threadRef: ScopedThreadRef) => {
      const result = await unarchiveThread(threadRef);
      if (result._tag === "Success") {
        refreshArchivedThreads();
      } else if (!isAtomCommandInterrupted(result)) {
        showArchiveError("Failed to unarchive thread", squashAtomCommandFailure(result));
      }
    },
    [refreshArchivedThreads, unarchiveThread],
  );

  const deleteArchived = useCallback(
    async (threadRef: ScopedThreadRef) => {
      const result = await confirmAndDeleteThread(threadRef);
      if (result._tag === "Success") {
        refreshArchivedThreads();
      } else if (!isAtomCommandInterrupted(result)) {
        showArchiveError("Failed to delete thread", squashAtomCommandFailure(result));
      }
    },
    [confirmAndDeleteThread, refreshArchivedThreads],
  );

  const openMenu = useCallback(
    async (threadRef: ScopedThreadRef, position: { x: number; y: number }) => {
      const result = await settlePromise(async () => {
        const api = readLocalApi();
        if (!api) return;
        const clicked = await api.contextMenu.show(
          [
            { id: "unarchive", label: "Unarchive" },
            { id: "delete", label: "Delete", destructive: true },
          ],
          position,
        );
        if (clicked === "unarchive") await unarchive(threadRef);
        if (clicked === "delete") await deleteArchived(threadRef);
      });
      if (result._tag === "Failure") {
        showArchiveError("Archived thread action failed", squashAtomCommandFailure(result));
      }
    },
    [deleteArchived, unarchive],
  );

  return { unarchive, openMenu };
}

export type ArchivedThreadActions = ReturnType<typeof useArchivedThreadActions>;
