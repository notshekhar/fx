import { useEffect, useRef } from "react";
import { stopTurn } from "../../loop/handlers/dispatch";
import { takeSentMessage } from "./sentMessages";
import type { ComposerContent } from "./useComposerContent";
import type { ComposerHandles } from "./useComposerHandles";
import type { ThreadErrors } from "./useThreadErrors";
import type { ActiveThreadState } from "./useActiveThread";
import type { OptimisticMessages } from "./useOptimisticMessages";

/** Stops the running turn, with or without the messages queued behind it. */
export function useInterruptTurn({
  composer,
  content,
  errors,
  thread,
  optimistic,
}: {
  composer: ComposerHandles;
  content: ComposerContent;
  errors: ThreadErrors;
  thread: ActiveThreadState;
  optimistic: OptimisticMessages;
}) {
  const { scheduleComposerFocus } = composer;
  const { setThreadError } = errors;
  const { activeThread } = thread;
  const { queuedTurnsForThisThread, sendQueuedTurnEarly, dropOptimisticMessage } = optimistic;
  // The stop can take a moment: what comes back goes in as the composer is by then.
  const latest = useRef({ content, threadId: activeThread?.id });
  useEffect(() => {
    latest.current = { content, threadId: activeThread?.id };
  });

  /**
   * Escape mid-turn, the terminal's way: stop what is running and send the
   * next queued message, keeping the rest queued behind it. Only the Stop
   * button takes the queue back.
   */
  const onEscapeInterrupt = () => {
    const next = queuedTurnsForThisThread[0];
    if (next) sendQueuedTurnEarly(next.id);
    else void onInterrupt();
  };

  /** Stops the turn; a message it had not answered goes back to the composer. */
  const onInterrupt = async () => {
    if (!activeThread) return;
    try {
      const takenBack = await stopTurn(activeThread.id);
      if (takenBack.length === 0) return;
      for (const message of takenBack) dropOptimisticMessage(message.id);
      const snapshots = takenBack.map(takeSentMessage);
      // Another thread opened meanwhile: this thread's own composer is written, not the open one.
      if (latest.current.threadId !== activeThread.id) {
        content.putBackInDraft(snapshots);
        return;
      }
      latest.current.content.putBackInComposer(snapshots);
      scheduleComposerFocus();
    } catch (error) {
      setThreadError(
        activeThread.id,
        error instanceof Error ? error.message : "Failed to interrupt the current turn.",
      );
    }
  };
  return { onEscapeInterrupt, onInterrupt };
}

export type InterruptTurn = ReturnType<typeof useInterruptTurn>;
