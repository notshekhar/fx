import { scopedThreadKey } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import { useCallback } from "react";

import type { ProjectScriptInfo } from "~/loop/projectScripts";
import { useRightPanelStore } from "~/rightPanelStore";
import { terminalEnvironment } from "~/state/terminal";
import { useAtomCommand } from "~/state/use-atom-command";

import { requestTerminalFocus, terminalFocusKey } from "./focusRequests";
import { threadTerminalIds } from "./terminalGroups";

/**
 * Runs an `oren.json` action the way t3code does: in a new terminal tab of the
 * thread, at the project root, typed into the shell so it stays there to be
 * read, stopped with ⌃C, or run again.
 *
 * The shell is opened before the command is written: a write to a terminal
 * the host has not opened yet has nowhere to go. One opened but not yet
 * spawned holds the input and replays it once the shell starts.
 */
export function useRunProjectScript(threadRef: ScopedThreadRef | null, cwd: string | null) {
  const open = useAtomCommand(terminalEnvironment.open, { reportFailure: true });
  const write = useAtomCommand(terminalEnvironment.write, { reportFailure: true });
  return useCallback(
    async (script: ProjectScriptInfo) => {
      if (!threadRef || !cwd) return;
      const terminalId = useRightPanelStore.getState().openTerminal(threadRef, threadTerminalIds(threadRef));
      const target = { threadId: threadRef.threadId, terminalId };
      const opened = await open({ environmentId: threadRef.environmentId, input: { ...target, cwd } });
      if (opened._tag !== "Success") return;
      await write({ environmentId: threadRef.environmentId, input: { ...target, data: `${script.command}\r` } });
      requestTerminalFocus(terminalFocusKey(scopedThreadKey(threadRef), terminalId));
    },
    [cwd, open, threadRef, write],
  );
}
