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
import { cycleTerminal, groupOf, threadTerminalIds, useTerminalGroupsStore } from "./terminalGroups";

/**
 * The thread's terminal tabs, as the thread view drives them: open one, ⌘J
 * between them and the chat, step between panes, focus one, and end the
 * shells behind tabs that close. Terminals belong to the thread, so
 * everything here is keyed by it.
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
      const tabActive = groupOf(useTerminalGroupsStore.getState().groups, threadRef, terminalId).activeId;
      requestTerminalFocus(terminalFocusKey(scopedThreadKey(threadRef), tabActive));
    },
    [threadRef],
  );

  const openTerminal = useCallback(() => {
    if (!threadRef || !available) return;
    const id = useRightPanelStore.getState().openTerminal(threadRef, threadTerminalIds(threadRef));
    requestTerminalFocus(terminalFocusKey(scopedThreadKey(threadRef), id));
  }, [available, threadRef]);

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

  const stepTerminal = useStepTerminal(threadRef);

  /** Ends one shell; the tab or pane that held it is the caller's to remove. */
  const closeShell = useCallback(
    (terminalId: string) => {
      if (!threadRef) return;
      void closeTerminal({
        environmentId: threadRef.environmentId,
        input: { threadId: threadRef.threadId, terminalId },
      });
    },
    [closeTerminal, threadRef],
  );

  /** Ends every shell behind terminal tabs that are closing, split panes included. */
  const closeTerminalSessions = useCallback(
    (surfaces: readonly RightPanelSurface[]) => {
      if (!threadRef) return;
      const groups = useTerminalGroupsStore.getState();
      for (const surface of surfaces) {
        if (surface.kind !== "terminal") continue;
        for (const terminalId of groupOf(groups.groups, threadRef, surface.resourceId).terminalIds) {
          closeShell(terminalId);
        }
        groups.forget(threadRef, surface.resourceId);
      }
    },
    [closeShell, threadRef],
  );

  useEffect(
    () =>
      subscribeTerminalAction((action) => {
        if (action === "new") openTerminal();
        else if (action === "next") stepTerminal(1);
        else if (action === "previous") stepTerminal(-1);
      }),
    [openTerminal, stepTerminal],
  );

  return { available, openTerminal, toggleTerminal, focusTerminal, closeShell, closeTerminalSessions };
}

/** Next / previous pane across the thread's terminal tabs, wrapping (t3code's ⌘⇧] / ⌘⇧[). */
function useStepTerminal(threadRef: ScopedThreadRef | null) {
  return useCallback(
    (step: 1 | -1) => {
      if (!threadRef) return;
      const panel = useRightPanelStore.getState();
      const groups = useTerminalGroupsStore.getState();
      const active = selectActiveRightPanelSurface(panel.byThreadKey, threadRef);
      const current = active?.kind === "terminal" ? groupOf(groups.groups, threadRef, active.resourceId).activeId : null;
      const target = cycleTerminal(threadTerminalIds(threadRef), current, step);
      if (target === null) return;
      const tabs = selectTerminalIds(selectThreadRightPanelState(panel.byThreadKey, threadRef));
      const tab = tabs.find((tabId) => groupOf(groups.groups, threadRef, tabId).terminalIds.includes(target));
      if (tab === undefined) return;
      panel.activateSurface(threadRef, `terminal:${tab}`);
      groups.setActive(threadRef, tab, target);
      requestTerminalFocus(terminalFocusKey(scopedThreadKey(threadRef), target));
    },
    [threadRef],
  );
}
