import { useEffect, useState, useCallback, useRef } from "react";
import type { MessageId } from "@loop/contracts";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import type { ChatViewCommands, ComposerDraftActions } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ThreadErrors } from "./useThreadErrors";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadEnvironmentState } from "./useThreadEnvironment";
import type { TurnDispatch } from "./useTurnDispatch";
import type { TimelineEntries } from "./useTimelineEntries";

/** Rewinds the thread to an earlier prompt and hands that prompt back to the composer. */
export function useEditFromHere({
  commands,
  drafts,
  route,
  errors,
  thread,
  environment,
  dispatch,
  timeline,
}: {
  commands: ChatViewCommands;
  drafts: ComposerDraftActions;
  route: ThreadSource;
  errors: ThreadErrors;
  thread: ActiveThreadState;
  environment: ThreadEnvironmentState;
  dispatch: TurnDispatch;
  timeline: TimelineEntries;
}) {
  const { revertThreadCheckpoint } = commands;
  const { setComposerDraftPrompt } = drafts;
  const { environmentId, composerDraftTarget } = route;
  const { setThreadError } = errors;
  const { activeThread, phase } = thread;
  const { activeEnvironmentUnavailable, activeEnvironmentUnavailableLabel } = environment;
  const { setIsRevertingCheckpoint, isRevertingCheckpoint, isSendBusy, isConnecting } = dispatch;
  const { revertTurnCountByUserMessageId } = timeline;

  useEffect(() => {
    setIsRevertingCheckpoint(false);
  }, [activeThread?.id, setIsRevertingCheckpoint]);

  /** The prompt "Edit from here" was asked on, while its dialog is open. */
  const [editFromHere, setEditFromHere] = useState<{
    messageId: MessageId;
    turnCount: number;
  } | null>(null);
  const onRevertToTurnCount = useCallback(
    async (turnCount: number, restoreFiles: boolean, messageId: MessageId) => {
      if (!activeThread || isRevertingCheckpoint) return;

      if (activeEnvironmentUnavailable && activeEnvironmentUnavailableLabel) {
        setThreadError(
          activeThread.id,
          `Reconnect ${activeEnvironmentUnavailableLabel} before reverting checkpoints.`,
        );
        return;
      }
      if (phase === "running" || isSendBusy || isConnecting) {
        setThreadError(activeThread.id, "Interrupt the current turn before reverting checkpoints.");
        return;
      }
      const prompt = activeThread.messages.find((message) => message.id === messageId)?.text ?? "";

      setIsRevertingCheckpoint(true);
      setThreadError(activeThread.id, null);
      const result = await revertThreadCheckpoint({
        environmentId,
        input: {
          threadId: activeThread.id,
          turnCount,
          restoreFiles,
        },
      });
      // The prompt goes back to the composer, to edit and send again.
      if (result._tag === "Success" && prompt) setComposerDraftPrompt(composerDraftTarget, prompt);
      setEditFromHere(null);
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        setThreadError(
          activeThread.id,
          error instanceof Error ? error.message : "Failed to revert thread state.",
        );
      }
      setIsRevertingCheckpoint(false);
    },
    [
      setIsRevertingCheckpoint,
      activeThread,
      activeEnvironmentUnavailable,
      activeEnvironmentUnavailableLabel,
      composerDraftTarget,
      environmentId,
      isConnecting,
      isRevertingCheckpoint,
      isSendBusy,
      phase,
      revertThreadCheckpoint,
      setComposerDraftPrompt,
      setThreadError,
    ],
  );
  // The Map is read from a ref at call-time so the callback reference is
  // fully stable and never busts context identity.
  const revertTurnCountRef = useRef(revertTurnCountByUserMessageId);
  revertTurnCountRef.current = revertTurnCountByUserMessageId;
  const onRevertUserMessage = useCallback((messageId: MessageId) => {
    const targetTurnCount = revertTurnCountRef.current.get(messageId);
    if (typeof targetTurnCount !== "number") {
      return;
    }
    setEditFromHere({ messageId, turnCount: targetTurnCount });
  }, []);
  return { editFromHere, setEditFromHere, onRevertToTurnCount, onRevertUserMessage };
}

export type EditFromHere = ReturnType<typeof useEditFromHere>;
