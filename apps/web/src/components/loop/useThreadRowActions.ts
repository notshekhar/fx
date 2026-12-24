/**
 * What a thread row can do: the right-click menu, and archiving.
 *
 * loop's own sidebars drew rows you could only OPEN. Upstream's has carried a
 * full context menu the whole time, and it is a native one — `api.contextMenu`
 * hands the items to Electron (with a DOM fallback in the browser), which is
 * why a right-click there feels like the OS and a `<div onContextMenu>` never
 * does.
 *
 * The items are upstream's, minus the ones that need machinery loop's sidebars
 * do not have (multi-select, snooze presets, title regeneration) and Settle,
 * which oren's sidebars don't use; plus Rename, which turns the row's title into
 * a field, Copy thread ID, for handing a thread to another agent, and
 * Download thread, which saves it as Markdown in Downloads, and Move to…, which
 * takes it to another of your machines. Delete keeps its confirm while Archive
 * deliberately does not: nothing is destroyed, and Settings → Archive puts it
 * straight back.
 */
import { scopeThreadRef } from "@loop/runtime/environment";
import { isAtomCommandInterrupted, settlePromise, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { useCallback, useMemo } from "react";

import { useThreadActions } from "../../hooks/useThreadActions";
import { readLocalApi } from "../../localApi";
import { loopSessionIdFor } from "../../loop/handlers/dispatch";
import { downloadThread } from "../../loop/threadDownload";
import { setThreadPinned } from "../../loop/threadPins";
import { startRenaming } from "../../loop/threadTitle";
import { useProjects } from "../../state/entities";
import { moveMenuItems, pickedMoveTarget, requestMove } from "../machines/moveRequest";
import { useComputerScope } from "../sidebar/useComputerScope";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { threadIsWorking, type SidebarThreadRow } from "./sidebarThreads.logic";

export interface ThreadRowActions {
  readonly openContextMenu: (row: SidebarThreadRow, position: { x: number; y: number }) => void;
  readonly archive: (row: SidebarThreadRow) => void;
}

function reportError(title: string, error: unknown): void {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: error instanceof Error ? error.message : "An error occurred.",
    }),
  );
}

function report(title: string, result: { _tag: string }): void {
  if (result._tag !== "Failure" || isAtomCommandInterrupted(result as never)) return;
  reportError(title, squashAtomCommandFailure(result as never));
}

export function useThreadRowActions(): ThreadRowActions {
  const projects = useProjects();
  const { computers } = useComputerScope();
  const { archiveThread, confirmAndDeleteThread } = useThreadActions();

  // A thread's path is its worktree when it has one, and its project's
  // workspace root otherwise — the same fallback upstream's menu makes.
  const cwdByProjectKey = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const project of projects) {
      byKey.set(`${project.environmentId}:${project.id}`, project.workspaceRoot);
    }
    return byKey;
  }, [projects]);

  const archive = useCallback(
    (row: SidebarThreadRow) => {
      void (async () => {
        const result = await archiveThread(scopeThreadRef(row.environmentId, row.id));
        report("Failed to archive thread", result);
      })();
    },
    [archiveThread],
  );

  const setPinned = useCallback(async (row: SidebarThreadRow, pinned: boolean) => {
    try {
      await setThreadPinned(loopSessionIdFor(row.id), pinned);
    } catch (error) {
      reportError(pinned ? "Failed to pin thread" : "Failed to unpin thread", error);
    }
  }, []);

  const copy = useCallback((value: string, label: string) => {
    void navigator.clipboard
      .writeText(value)
      .then(() => toastManager.add({ type: "success", title: `${label} copied` }))
      .catch(() => toastManager.add({ type: "error", title: `Could not copy the ${label.toLowerCase()}` }));
  }, []);

  const openContextMenu = useCallback(
    (row: SidebarThreadRow, position: { x: number; y: number }) => {
      void (async () => {
        const api = readLocalApi();
        if (!api) return;
        const threadRef = scopeThreadRef(row.environmentId, row.id);
        const projectRoot = cwdByProjectKey.get(`${row.environmentId}:${row.projectId}`);
        const path = row.worktreePath ?? projectRoot;
        const pinned = row.pinnedAt !== null;

        const clicked = await settlePromise(() =>
          api.contextMenu.show<string>(
            [
              pinned
                ? { id: "unpin" as const, label: "Unpin thread", icon: "pin" }
                : { id: "pin" as const, label: "Pin thread", icon: "pin" },
              { id: "rename" as const, label: "Rename thread", icon: "pencil" },
              // The gentler neighbour of Delete, and deliberately next to it:
              // most of what you want out of the sidebar you do not want gone.
              { id: "archive" as const, label: "Archive", icon: "archive" },
              ...(path ? [{ id: "copy-path" as const, label: "Copy path", icon: "copy" }] : []),
              ...(row.branch
                ? [{ id: "copy-branch" as const, label: "Copy branch", icon: "copy" }]
                : []),
              // The id the threads tools take (`thread_id`), so you can point
              // another agent at this thread to message or stop it.
              { id: "copy-id" as const, label: "Copy thread ID", icon: "copy" },
              { id: "download" as const, label: "Download thread", icon: "download" },
              ...moveMenuItems(computers, { environmentId: row.environmentId, working: row.state === "working" }),
              { id: "delete" as const, label: "Delete", destructive: true, icon: "trash" },
            ],
            position,
          ),
        );
        if (clicked._tag === "Failure") return;
        const moveTo = pickedMoveTarget(computers, clicked.value);
        if (moveTo) {
          requestMove(row, projectRoot ?? null, moveTo);
          return;
        }

        switch (clicked.value) {
          case "pin":
          case "unpin":
            await setPinned(row, clicked.value === "pin");
            return;
          case "rename":
            startRenaming(row.id);
            return;
          case "archive":
            archive(row);
            return;
          case "copy-path":
            if (path) copy(path, "Path");
            return;
          case "copy-branch":
            if (row.branch) copy(row.branch, "Branch");
            return;
          case "copy-id":
            copy(loopSessionIdFor(row.id), "Thread ID");
            return;
          case "download":
            await downloadThread(loopSessionIdFor(row.id));
            return;
          case "delete":
            // Keeps its confirmation (honouring the confirmThreadDelete
            // setting) — this is the one item here that destroys something.
            report("Failed to delete thread", await confirmAndDeleteThread(threadRef));
            return;
          default:
            return;
        }
      })();
    },
    [archive, computers, confirmAndDeleteThread, copy, cwdByProjectKey, setPinned],
  );

  return { openContextMenu, archive };
}
