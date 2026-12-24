import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { scopedThreadKey, scopeThreadRef } from "@loop/runtime/environment";
import type { LocalApi, ScopedThreadRef } from "@loop/contracts";
import { useCallback } from "react";
import { settlePromise } from "@loop/runtime/state/runtime";
import { readLocalApi } from "../../localApi";
import { useUiStateStore } from "../../uiStateStore";
import { useThreadSelectionStore } from "../../threadSelectionStore";
import { resolveSnoozePresets } from "../Sidebar.snooze";
import { pickedMoveTarget, requestMove } from "../machines/moveRequest";
import { useComputerScope } from "../sidebar/useComputerScope";
import { threadKeyOf, threadProjectKey } from "./threadKeys";
import type { ServerConfigs } from "./threadCapabilities";
import type { LiveSidebarRef } from "./useLiveSidebar";
import type { ThreadRename } from "./useThreadRename";
import type { ParkThreads, ThreadActions } from "./useParkThreads";
import type { ThreadCopy } from "./useThreadCopy";
import { pickedSnoozePreset, threadMenuItems } from "./threadMenuItems";
import { useSelectionMenu } from "./useSelectionMenu";
import { useThreadMenuActions } from "./useThreadMenuActions";

/** The context menu of a thread, or of the whole selection when the thread is part of it. */
export function useThreadMenu(input: {
  liveRef: LiveSidebarRef;
  serverConfigs: ServerConfigs;
  projectCwdByKey: ReadonlyMap<string, string>;
  park: ParkThreads;
  copy: ThreadCopy;
  threadActions: ThreadActions;
  startThreadRename: ThreadRename["startThreadRename"];
}) {
  const { liveRef, park, projectCwdByKey, serverConfigs, startThreadRename, threadActions } = input;
  const { computers } = useComputerScope();
  const { attemptSettle, attemptSnooze, attemptUnsettle, attemptUnsnooze } = park;
  const markThreadUnread = useUiStateStore((s) => s.markThreadUnread);
  const showSelectionMenu = useSelectionMenu(
    liveRef,
    serverConfigs,
    park,
    threadActions.deleteThread,
  );
  const { archive, copyBranch, copyPath, newThreadOnBranch, regenerateTitle, remove } =
    useThreadMenuActions(liveRef, projectCwdByKey, input.copy, threadActions);

  const runMenuItem = useCallback(
    async (api: LocalApi, id: string | null, thread: EnvironmentThreadShell) => {
      const threadRef = scopeThreadRef(thread.environmentId, thread.id);
      switch (id) {
        case "new-thread-on-branch":
          return newThreadOnBranch(thread);
        case "settle":
          return attemptSettle(threadRef);
        case "unsettle":
          return attemptUnsettle(threadRef);
        case "unsnooze":
          return attemptUnsnooze(threadRef);
        case "rename":
          return startThreadRename(threadRef, thread.title);
        case "regenerate-title":
          return regenerateTitle(thread);
        case "mark-unread":
          return markThreadUnread(threadKeyOf(thread), thread.latestTurn?.completedAt);
        case "archive":
          return archive(threadRef);
        case "copy-path":
          return copyPath(thread);
        case "copy-branch":
          return copyBranch(thread);
        case "delete":
          return remove(api, threadRef, thread.title);
        default:
          return;
      }
    },
    [
      archive,
      attemptSettle,
      attemptUnsettle,
      attemptUnsnooze,
      copyBranch,
      copyPath,
      markThreadUnread,
      newThreadOnBranch,
      regenerateTitle,
      remove,
      startThreadRename,
    ],
  );

  return useCallback(
    (threadRef: ScopedThreadRef, position: { x: number; y: number }) => {
      void (async () => {
        const api = readLocalApi();
        if (!api) return;
        const threadKey = scopedThreadKey(threadRef);
        const selectionState = useThreadSelectionStore.getState();
        if (selectionState.hasSelection() && selectionState.selectedThreadKeys.has(threadKey)) {
          await showSelectionMenu(position);
          return;
        }
        const live = liveRef.current;
        const thread = live.threadByKey.get(threadKey);
        if (!thread) return;
        // Presets resolve at menu-open time (same as the popover).
        const snoozePresets = resolveSnoozePresets(new Date());
        const items = threadMenuItems({
          thread,
          serverConfigs,
          computers,
          isSettled: live.settledThreadKeys.has(threadKey),
          isSnoozed: live.snoozedThreadKeys.has(threadKey),
          snoozePresets,
        });
        const clicked = await settlePromise(() => api.contextMenu.show(items, position));
        if (clicked._tag === "Failure") return;
        if (clicked.value?.startsWith("snooze:")) {
          const preset = pickedSnoozePreset(snoozePresets, clicked.value);
          if (preset) attemptSnooze(threadRef, preset);
          return;
        }
        const moveTo = pickedMoveTarget(computers, clicked.value);
        if (moveTo) {
          requestMove(thread, projectCwdByKey.get(threadProjectKey(thread)) ?? null, moveTo);
          return;
        }
        await runMenuItem(api, clicked.value, thread);
      })();
    },
    [attemptSnooze, computers, liveRef, projectCwdByKey, runMenuItem, serverConfigs, showSelectionMenu],
  );
}
