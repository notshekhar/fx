import { canSnooze } from "@loop/runtime/state/thread-settled";
import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { scopeThreadRef } from "@loop/runtime/environment";
import { useCallback } from "react";
import { settlePromise } from "@loop/runtime/state/runtime";
import type { LocalApi } from "@loop/contracts";
import { readLocalApi } from "../../localApi";
import { useUiStateStore } from "../../uiStateStore";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { useClientSettings } from "../../hooks/useSettings";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { buildBulkTitleRegenerationContextMenuItem } from "../Sidebar.logic";
import { resolveSnoozePresets, type SnoozePreset } from "../Sidebar.snooze";
import { threadKeyOf } from "./threadKeys";
import { type ServerConfigs, threadSupports } from "./threadCapabilities";
import { showCommandFailure } from "./sidebarToasts";
import type { LiveSidebar, LiveSidebarRef } from "./useLiveSidebar";
import type { ParkThreads, ThreadActions } from "./useParkThreads";
import { pickedSnoozePreset, selectionMenuItems } from "./threadMenuItems";
import { mayDeleteThreads } from "./confirmThreadDelete";

/** What each item of the selection menu does; every one acts on the threads the menu counted. */
function useSelectionActions(liveRef: LiveSidebarRef, park: ParkThreads) {
  const { attemptSettle, attemptSnooze } = park;
  const updateThreadMetadata = useAtomCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const clearSelection = useThreadSelectionStore((s) => s.clearSelection);
  const markThreadUnread = useUiStateStore((s) => s.markThreadUnread);

  const snoozeSelection = useCallback(
    (threads: readonly EnvironmentThreadShell[], preset: SnoozePreset) => {
      // Post-snooze navigation must skip threads snoozing in this same
      // batch — they are all leaving the card block together.
      const coSnoozingKeys = new Set(threads.map(threadKeyOf));
      for (const thread of threads) {
        attemptSnooze(scopeThreadRef(thread.environmentId, thread.id), preset, {
          coSnoozingKeys,
        });
      }
      clearSelection();
    },
    [attemptSnooze, clearSelection],
  );

  const regenerateTitles = useCallback(
    async (threads: readonly EnvironmentThreadShell[]) => {
      for (const thread of threads) {
        const result = await updateThreadMetadata({
          environmentId: thread.environmentId,
          input: { threadId: thread.id, regenerateTitle: true },
        });
        if (result._tag === "Success") continue;
        showCommandFailure("Failed to regenerate thread titles", result);
        return;
      }
      clearSelection();
    },
    [clearSelection, updateThreadMetadata],
  );

  const settleSelection = useCallback(
    (threadKeys: readonly string[]) => {
      // Post-settle navigation must skip threads settling in this same
      // batch — they are all leaving the card block together. Rows that
      // are already explicitly settled are skipped: nothing to do on a
      // valid mixed selection.
      const coSettlingKeys = new Set(threadKeys);
      for (const threadKey of threadKeys) {
        const thread = liveRef.current.threadByKey.get(threadKey);
        if (!thread || thread.settledOverride === "settled") continue;
        attemptSettle(scopeThreadRef(thread.environmentId, thread.id), { coSettlingKeys });
      }
      clearSelection();
    },
    [attemptSettle, clearSelection, liveRef],
  );

  const markSelectionUnread = useCallback(
    (threadKeys: readonly string[]) => {
      for (const threadKey of threadKeys) {
        const thread = liveRef.current.threadByKey.get(threadKey);
        markThreadUnread(threadKey, thread?.latestTurn?.completedAt);
      }
      clearSelection();
    },
    [clearSelection, liveRef, markThreadUnread],
  );

  return { snoozeSelection, regenerateTitles, settleSelection, markSelectionUnread };
}

function useDeleteSelection(liveRef: LiveSidebarRef, deleteThread: ThreadActions["deleteThread"]) {
  const confirmThreadDelete = useClientSettings((s) => s.confirmThreadDelete);
  const removeFromSelection = useThreadSelectionStore((s) => s.removeFromSelection);
  return useCallback(
    async (api: LocalApi, threadKeys: readonly string[]) => {
      const count = threadKeys.length;
      const mayDelete = await mayDeleteThreads(api, confirmThreadDelete, [
        `Delete ${count} thread${count === 1 ? "" : "s"}?`,
        "This permanently clears conversation history for these threads.",
      ]);
      if (!mayDelete) return;
      // Grown as deletions actually land, never seeded with the whole batch:
      // orphaned-worktree detection must only discount threads that are
      // really gone, or the first delete would treat still-alive batch mates
      // as deleted and remove a worktree they still point at.
      const deletedThreadKeys = new Set<string>();
      for (const threadKey of threadKeys) {
        const thread = liveRef.current.threadByKey.get(threadKey);
        if (!thread) continue;
        const result = await deleteThread(scopeThreadRef(thread.environmentId, thread.id), {
          deletedThreadKeys,
        });
        if (result._tag === "Failure") {
          showCommandFailure("Failed to delete threads", result);
          return;
        }
        deletedThreadKeys.add(threadKey);
      }
      removeFromSelection(threadKeys);
    },
    [confirmThreadDelete, deleteThread, liveRef, removeFromSelection],
  );
}

/** The selected threads a menu can act on, and what they all allow. */
function readSelection({ threadByKey }: LiveSidebar, serverConfigs: ServerConfigs) {
  // One exact actionable set: keys whose rows are actually rendered
  // right now. Selections can outlive their rows (settled-tail paging,
  // thread deletion elsewhere) and the menu labels must count only what
  // the actions will touch.
  const threadKeys = [...useThreadSelectionStore.getState().selectedThreadKeys].filter(
    (threadKey) => threadByKey.has(threadKey),
  );
  const threads = threadKeys.flatMap((threadKey) => {
    const thread = threadByKey.get(threadKey);
    return thread ? [thread] : [];
  });
  // Snooze (N) is offered when every selected thread can actually take
  // it — a mixed selection with blocked-on-you work would half-apply.
  const now = new Date().toISOString();
  const canSnoozeAll = threads.every(
    (thread) =>
      threadSupports(serverConfigs, thread, "threadSnooze") && canSnooze(thread, { now }),
  );
  const supportedTitles = threads.filter((thread) =>
    threadSupports(serverConfigs, thread, "threadTitleRegeneration"),
  );
  const actionableTitles = supportedTitles.filter((thread) => thread.titleRegeneration == null);
  return { actionableTitles, canSnoozeAll, supportedTitles, threadKeys, threads };
}

/** The context menu of several selected threads. */
export function useSelectionMenu(
  liveRef: LiveSidebarRef,
  serverConfigs: ServerConfigs,
  park: ParkThreads,
  deleteThread: ThreadActions["deleteThread"],
) {
  const { markSelectionUnread, regenerateTitles, settleSelection, snoozeSelection } =
    useSelectionActions(liveRef, park);
  const deleteSelection = useDeleteSelection(liveRef, deleteThread);
  return useCallback(
    async (position: { x: number; y: number }) => {
      const api = readLocalApi();
      if (!api) return;
      const { actionableTitles, canSnoozeAll, supportedTitles, threadKeys, threads } =
        readSelection(liveRef.current, serverConfigs);
      if (threadKeys.length === 0) return;
      const snoozePresets = resolveSnoozePresets(new Date());
      const items = selectionMenuItems({
        count: threadKeys.length,
        canSnooze: canSnoozeAll,
        snoozePresets,
        titleRegenerationMenuItem: buildBulkTitleRegenerationContextMenuItem({
          supportedCount: supportedTitles.length,
          actionableCount: actionableTitles.length,
        }),
      });
      const clicked = await settlePromise(() => api.contextMenu.show(items, position));
      if (clicked._tag === "Failure") return;
      if (clicked.value?.startsWith("snooze:")) {
        const preset = pickedSnoozePreset(snoozePresets, clicked.value);
        if (preset) snoozeSelection(threads, preset);
        return;
      }
      switch (clicked.value) {
        case "regenerate-title":
          await regenerateTitles(actionableTitles);
          return;
        case "settle":
          settleSelection(threadKeys);
          return;
        case "mark-unread":
          markSelectionUnread(threadKeys);
          return;
        case "delete":
          await deleteSelection(api, threadKeys);
          return;
        default:
          return;
      }
    },
    [
      deleteSelection,
      liveRef,
      markSelectionUnread,
      regenerateTitles,
      serverConfigs,
      settleSelection,
      snoozeSelection,
    ],
  );
}
