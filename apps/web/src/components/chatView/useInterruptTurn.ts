import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { revokeUserMessagePreviewUrls, buildThreadTurnInterruptInput } from "../ChatView.logic";
import { toastManager, stackedThreadToast } from "../ui/toast";
import type { ChatViewCommands } from "./threadActions";
import type { ThreadSource } from "./useThreadSource";
import type { ThreadErrors } from "./useThreadErrors";
import type { ActiveThreadState } from "./useActiveThread";
import type { OptimisticMessages } from "./useOptimisticMessages";

/** Stops the running turn, with or without the messages queued behind it. */
export function useInterruptTurn({
  commands,
  route,
  errors,
  thread,
  optimistic,
}: {
  commands: ChatViewCommands;
  route: ThreadSource;
  errors: ThreadErrors;
  thread: ActiveThreadState;
  optimistic: OptimisticMessages;
}) {
  const { interruptThreadTurn } = commands;
  const { environmentId } = route;
  const { setThreadError } = errors;
  const { activeThread } = thread;
  const { queuedTurnsForThisThread, sendQueuedTurnEarly, setOptimisticUserMessages } = optimistic;

  /**
   * Escape mid-turn, the terminal's way: stop what is running and send the
   * next queued message, keeping the rest queued behind it. Only the Stop
   * button discards the queue — Esc used to share its path, and every queued
   * message vanished with the turn it was waiting on.
   */
  const onEscapeInterrupt = () => {
    const next = queuedTurnsForThisThread[0];
    if (next) sendQueuedTurnEarly(next.id);
    else void onInterrupt();
  };

  const onInterrupt = async () => {
    if (!activeThread) return;
    // Stopping discards whatever was queued behind this turn — it was queued
    // expecting the turn to finish. That is the right call, but it must not be
    // a silent one: the messages were typed, and the strip they were sitting in
    // simply disappears. loop's terminal splits these (Esc aborts and keeps the
    // queue, Ctrl+C clears it); here there is one Stop, so it says what it took.
    const discarded = queuedTurnsForThisThread.map((turn) => turn.id);
    if (discarded.length > 0) {
      // Their optimistic rows were held out of the transcript while they were
      // queued. Dropping the queue without dropping these would make each one
      // POP INTO the conversation as a message that was never sent.
      const discardedIds = new Set(discarded);
      setOptimisticUserMessages((existing) => {
        for (const message of existing) {
          if (discardedIds.has(message.id)) revokeUserMessagePreviewUrls(message);
        }
        const next = existing.filter((message) => !discardedIds.has(message.id));
        return next.length === existing.length ? existing : next;
      });
      toastManager.add(
        stackedThreadToast({
          type: "warning",
          title: `Stopped — ${discarded.length} queued message${discarded.length === 1 ? "" : "s"} discarded`,
          description: "Queued messages are dropped when you stop a turn.",
        }),
      );
    }
    const result = await interruptThreadTurn({
      environmentId,
      input: buildThreadTurnInterruptInput(activeThread),
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      setThreadError(
        activeThread.id,
        error instanceof Error ? error.message : "Failed to interrupt the current turn.",
      );
    }
  };
  return { onEscapeInterrupt, onInterrupt };
}

export type InterruptTurn = ReturnType<typeof useInterruptTurn>;
