/**
 * Moves a thread to another machine: the conversation goes there and carries on
 * in that machine's copy of the project, with what is typed but not sent. The
 * window follows it when it is the one that is open.
 */
import { ThreadId as ThreadIds } from "@loop/contracts";
import { scopeThreadRef } from "@loop/runtime/environment";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useRef } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { baseName } from "../../lib/filePaths";
import { moveThread, textForMachine, type MovedThread } from "../../loop/moveThread";
import { waitForThreadShell } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { folderName } from "../settings/folderLabel";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { machineInText, type MachineOption } from "./machineOptions";
import type { MovableThread, MoveRequest } from "./moveRequest";

export function useMoveThread(): (request: MoveRequest, folder: string) => Promise<void> {
  const navigate = useNavigate();
  const { threadId: openThreadId } = useParams({ strict: false }) as { threadId?: string };
  // Read once the move is done: another thread may have been opened by then.
  const openThread = useRef(openThreadId);
  openThread.current = openThreadId;

  return async ({ thread, to }, folder) => {
    const progress = toastManager.add(stackedThreadToast({ type: "loading", title: `Moving to ${machineInText(to)}…`, timeout: 0 }));
    try {
      const { there, moved } = await carryOver(thread, to, folder);
      if (openThread.current === thread.threadId) {
        await navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(there), replace: true });
      }
      reportMoved(to, folder, moved);
    } catch (error) {
      reportMoveFailure(error);
    } finally {
      toastManager.close(progress);
    }
  };
}

/** The thread and its unsent message, on the other machine. */
async function carryOver({ environmentId, threadId, sessionId }: MovableThread, to: MachineOption, folder: string) {
  const { getComposerDraft, setPrompt, addImages } = useComposerDraftStore.getState();
  const unsent = getComposerDraft(scopeThreadRef(environmentId, threadId));
  const prompt = await textForMachine(unsent?.prompt ?? "", to.environmentId);
  const moved = await moveThread({ sessionId, from: environmentId, to: to.environmentId, cwd: folder });
  const there = scopeThreadRef(to.environmentId, ThreadIds.make(moved.sessionId));
  if (prompt) setPrompt(there, prompt);
  if (unsent?.images.length) addImages(there, unsent.images);
  await waitForThreadShell(there);
  return { there, moved };
}

export function reportMoveFailure(error: unknown): void {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title: "Couldn't move the thread",
      description: error instanceof Error ? error.message : String(error),
    }),
  );
}

function reportMoved(to: MachineOption, folder: string, { leftBehind, stillThere }: MovedThread): void {
  const notes = [
    `It carries on in ${folderName(folder)}. Changes you haven't pushed stay on the old machine.`,
    ...(leftBehind.length > 0 ? [`Not brought along: ${leftBehind.map(baseName).join(", ")}.`] : []),
    ...(stillThere ? ["The old one couldn't be removed; delete it yourself."] : []),
  ];
  toastManager.add(stackedThreadToast({ type: stillThere ? "warning" : "success", title: `Moved to ${machineInText(to)}`, description: notes.join(" ") }));
}
