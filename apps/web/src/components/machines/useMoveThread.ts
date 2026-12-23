/**
 * Moves a thread that has started to another machine: the conversation goes
 * there and carries on in that machine's copy of the project, with what is
 * typed but not sent. The window follows it.
 */
import type { EnvironmentId, ThreadId } from "@loop/contracts";
import { ThreadId as ThreadIds } from "@loop/contracts";
import { scopeThreadRef } from "@loop/runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { baseName } from "../../lib/filePaths";
import { moveThread, textForMachine, type MovedThread } from "../../loop/moveThread";
import { waitForThreadShell } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { folderName } from "../settings/folderLabel";
import { stackedThreadToast, toastManager } from "../ui/toast";
import type { RunOnOption } from "./runOn.logic";
import { reportMoveFailure } from "./useMoveDraft";

export interface MovableThread {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly sessionId: string;
  readonly running: boolean;
}

export function useMoveThread({ environmentId, threadId, sessionId }: MovableThread) {
  const navigate = useNavigate();
  const [moving, setMoving] = useState(false);

  const move = async (to: RunOnOption, folder: string): Promise<void> => {
    setMoving(true);
    const progress = toastManager.add(stackedThreadToast({ type: "loading", title: `Moving to ${to.label}…`, timeout: 0 }));
    try {
      const { getComposerDraft, setPrompt, addImages } = useComposerDraftStore.getState();
      const unsent = getComposerDraft(scopeThreadRef(environmentId, threadId));
      const prompt = await textForMachine(unsent?.prompt ?? "", to.environmentId);
      const moved = await moveThread({ sessionId, from: environmentId, to: to.environmentId, cwd: folder });
      const there = scopeThreadRef(to.environmentId, ThreadIds.make(moved.sessionId));
      if (prompt) setPrompt(there, prompt);
      if (unsent?.images.length) addImages(there, unsent.images);
      await waitForThreadShell(there);
      await navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(there), replace: true });
      reportMoved(to, folder, moved);
    } catch (error) {
      reportMoveFailure(error);
    } finally {
      toastManager.close(progress);
      setMoving(false);
    }
  };
  return { move, moving };
}

function reportMoved(to: RunOnOption, folder: string, { leftBehind, stillThere }: MovedThread): void {
  const notes = [
    `It carries on in ${folderName(folder)}. Changes you haven't pushed stay on the old machine.`,
    ...(leftBehind.length > 0 ? [`Not brought along: ${leftBehind.map(baseName).join(", ")}.`] : []),
    ...(stillThere ? ["The old one couldn't be removed; delete it yourself."] : []),
  ];
  toastManager.add(stackedThreadToast({ type: stillThere ? "warning" : "success", title: `Moved to ${to.label}`, description: notes.join(" ") }));
}
