import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage } from "../../types";
import { useQueuedTurnsStore, queuedTurnsForThread } from "../../queuedTurnsStore";
import { sendQueuedTurnNow } from "../../loop/handlers/dispatch";
import { revokeUserMessagePreviewUrls } from "../ChatView.logic";
import type { ActiveThreadState } from "./useActiveThread";

/** Messages shown before the server has them, and the ones queued behind the running turn. */
export function useOptimisticMessages({ thread }: { thread: ActiveThreadState }) {
  const { activeThreadId } = thread;
  const [optimisticUserMessages, setOptimisticUserMessages] = useState<ChatMessage[]>([]);
  const optimisticUserMessagesRef = useRef(optimisticUserMessages);
  optimisticUserMessagesRef.current = optimisticUserMessages;
  useEffect(() => {
    return () => {
      for (const message of optimisticUserMessagesRef.current) {
        revokeUserMessagePreviewUrls(message);
      }
    };
  }, []);
  const dropOptimisticMessage = useCallback((id: string) => {
    setOptimisticUserMessages((existing) => {
      const removed = existing.filter((message) => message.id === id);
      for (const message of removed) revokeUserMessagePreviewUrls(message);
      const next = existing.filter((message) => message.id !== id);
      return next.length === existing.length ? existing : next;
    });
  }, []);
  // Subscribed to as a whole rather than through a filtering selector: zustand
  // compares by identity, and a selector that filters allocates a new array on
  // every read, so every thread would re-render on every unrelated queue change.
  const allQueuedTurns = useQueuedTurnsStore((state) => state.queue);
  const removeQueuedTurn = useQueuedTurnsStore((state) => state.remove);
  // Esc on a queued row: stop what is running and let this one go next.
  const sendQueuedTurnEarly = useCallback((id: string) => {
    void sendQueuedTurnNow(id);
  }, []);
  const cancelQueuedTurn = useCallback(
    (id: string) => {
      removeQueuedTurn(id);
      // The optimistic row was suppressed while the message was queued, but the
      // send path still holds it — dropping it here is what makes cancelling
      // final rather than "hidden until the next refold puts it back".
      dropOptimisticMessage(id);
    },
    [dropOptimisticMessage, removeQueuedTurn],
  );
  const queuedTurnsForThisThread = useMemo(
    () => queuedTurnsForThread(allQueuedTurns, activeThreadId),
    [allQueuedTurns, activeThreadId],
  );
  const queuedMessageIds = useMemo(
    () => new Set(queuedTurnsForThisThread.map((turn) => turn.id)),
    [queuedTurnsForThisThread],
  );

  return {
    optimisticUserMessages,
    setOptimisticUserMessages,
    dropOptimisticMessage,
    sendQueuedTurnEarly,
    cancelQueuedTurn,
    queuedTurnsForThisThread,
    queuedMessageIds,
  };
}

export type OptimisticMessages = ReturnType<typeof useOptimisticMessages>;
