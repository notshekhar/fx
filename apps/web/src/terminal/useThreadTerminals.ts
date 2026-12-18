import { scopedThreadKey } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import { useCallback, useEffect } from "react";

import { loopPty } from "~/loop/transport";
import {
  type RightPanelSurface,
  selectActiveRightPanelSurface,
  selectTerminalIds,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "~/rightPanelStore";
import { terminalEnvironment } from "~/state/terminal";
import { useAtomCommand } from "~/state/use-atom-command";

import { requestTerminalFocus, terminalFocusKey } from "./focusRequests";
import { subscribeTerminalAction } from "./terminalActionBus";

/**
 * The thread's terminal tabs, as the thread view drives them: open one, ⌘J
 * between them and the chat, focus one, and end the shells behind tabs that
 * close. Terminals belong to the thread, so everything here is keyed by it.
 */
export function useThreadTerminals(input: {
  readonly threadRef: ScopedThreadRef | null;
  /** The project folder (or the thread's worktree) a new shell starts in; null without one. */
  readonly cwd: string | null;
}) {
  const { threadRef, cwd } = input;
  const closeTerminal = useAtomCommand(terminalEnvironment.close, { reportFailure: false });
  const available = threadRef !== null && cwd !== null && loopPty() !== null;

  const focusTerminal = useCallback(
    (terminalId: string) => {
      if (!threadRef) return;
      requestTerminalFocus(terminalFocusKey(scopedThreadKey(threadRef), terminalId));
    },
    [threadRef],
  );

  const openTerminal = useCallback(() => {
    if (!threadRef || !available) return;
    focusTerminal(useRightPanelStore.getState().openTerminal(threadRef));
  }, [available, focusTerminal, threadRef]);

  /** ⌘J: hide a showing terminal, else show the thread's first one, else start one. */
  const toggleTerminal = useCallback(() => {
    if (!threadRef) return;
    const store = useRightPanelStore.getState();
    const active = selectActiveRightPanelSurface(store.byThreadKey, threadRef);
    if (active?.kind === "terminal") {
      store.close(threadRef);
      return;
    }
    const [existing] = selectTerminalIds(selectThreadRightPanelState(store.byThreadKey, threadRef));
    if (existing === undefined) {
      openTerminal();
      return;
    }
    store.activateSurface(threadRef, `terminal:${existing}`);
    focusTerminal(existing);
  }, [focusTerminal, openTerminal, threadRef]);

  /** Ends the shells behind terminal tabs that are closing; other surfaces are ignored. */
  const closeTerminalSessions = useCallback(
    (surfaces: readonly RightPanelSurface[]) => {
      if (!threadRef) return;
      for (const surface of surfaces) {
        if (surface.kind !== "terminal") continue;
        void closeTerminal({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId, terminalId: surface.resourceId },
        });
      }
    },
    [closeTerminal, threadRef],
  );

  useEffect(() => subscribeTerminalAction(openTerminal), [openTerminal]);

  return { available, openTerminal, toggleTerminal, focusTerminal, closeTerminalSessions };
}
