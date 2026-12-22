import type { ApprovalRequestId } from "@loop/contracts";
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import type { Thread, SessionPhase } from "../../types";
import {
  type LocalDispatchSnapshot,
  hasServerAcknowledgedLocalDispatch,
  createLocalDispatchSnapshot,
} from "../ChatView.logic";

/**
 * Longest an accepted send keeps the composer's local "sending" state while
 * the server's running state travels through the shell rebuild (~120ms
 * measured). Generous, because ending early is the bug it exists to stop.
 */
const SENT_DISPATCH_SETTLE_MS = 1000;

export function useLocalDispatchState(input: {
  activeThread: Thread | undefined;
  activeLatestTurn: Thread["latestTurn"] | null;
  phase: SessionPhase;
  activePendingApproval: ApprovalRequestId | null;
  activePendingUserInput: ApprovalRequestId | null;
  threadError: string | null | undefined;
}) {
  const [localDispatch, setLocalDispatch] = useState<LocalDispatchSnapshot | null>(null);
  const latestUserMessageId =
    input.activeThread?.messages.findLast((message) => message.role === "user")?.id ?? null;

  const settleTimerRef = useRef<number | null>(null);
  const clearSettleTimer = useCallback(() => {
    if (settleTimerRef.current === null) return;
    window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = null;
  }, []);
  useEffect(() => clearSettleTimer, [clearSettleTimer]);

  const resetLocalDispatch = useCallback(() => {
    clearSettleTimer();
    setLocalDispatch(null);
  }, [clearSettleTimer]);

  /**
   * A send the server accepted. Its "running" reaches this view only through
   * the shell's coalesced rebuild (SHELL_COALESCE_MS plus a `session.list`
   * round trip) — MEASURED ~120ms after `session.send` resolved. Dropping the
   * local snapshot at once left that gap with nothing working: the "Working"
   * row vanished and came back, and the whole transcript jumped 40px twice per
   * send. So the snapshot stays until the server's state shows the turn (see
   * `hasServerAcknowledgedLocalDispatch`), and the timer bounds the wait so an
   * acknowledgment that is never recognised cannot leave it spinning.
   */
  const settleLocalDispatch = useCallback(() => {
    clearSettleTimer();
    setLocalDispatch((current) => current && { ...current, accepted: true });
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      setLocalDispatch(null);
    }, SENT_DISPATCH_SETTLE_MS);
  }, [clearSettleTimer]);

  const serverAcknowledgedLocalDispatch = useMemo(
    () =>
      hasServerAcknowledgedLocalDispatch({
        localDispatch,
        phase: input.phase,
        latestTurn: input.activeLatestTurn,
        latestUserMessageId,
        session: input.activeThread?.session ?? null,
        hasPendingApproval: input.activePendingApproval !== null,
        hasPendingUserInput: input.activePendingUserInput !== null,
        threadError: input.threadError,
      }),
    [
      input.activeLatestTurn,
      input.activePendingApproval,
      input.activePendingUserInput,
      input.activeThread?.session,
      input.phase,
      input.threadError,
      latestUserMessageId,
      localDispatch,
    ],
  );
  const activeLocalDispatch = serverAcknowledgedLocalDispatch ? null : localDispatch;
  const beginLocalDispatch = useCallback(
    (options?: { preparingWorktree?: boolean }) => {
      const preparingWorktree = Boolean(options?.preparingWorktree);
      setLocalDispatch((current) => {
        const active = serverAcknowledgedLocalDispatch ? null : current;
        if (active) {
          return active.preparingWorktree === preparingWorktree
            ? active
            : { ...active, preparingWorktree };
        }
        return createLocalDispatchSnapshot(input.activeThread, options);
      });
    },
    [input.activeThread, serverAcknowledgedLocalDispatch],
  );

  return {
    beginLocalDispatch,
    resetLocalDispatch,
    settleLocalDispatch,
    localDispatchStartedAt: activeLocalDispatch?.startedAt ?? null,
    isPreparingWorktree: activeLocalDispatch?.preparingWorktree ?? false,
    isSendBusy: activeLocalDispatch !== null,
    isSendAccepted: activeLocalDispatch?.accepted ?? false,
  };
}
