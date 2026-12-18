import {
  createTerminalEnvironmentAtoms,
  EMPTY_TERMINAL_BUFFER_STATE,
  type TerminalBufferState,
} from "@loop/runtime/state/terminal";
import type { EnvironmentId, TerminalAttachInput } from "@loop/contracts";
import { useEffect, useMemo, useState } from "react";

import { connectionAtomRuntime } from "../connection/runtime";
import { useEnvironmentQuery } from "./query";

export const terminalEnvironment = createTerminalEnvironmentAtoms(connectionAtomRuntime);

/**
 * One terminal's buffer, attached for as long as the caller is mounted.
 *
 * The attach stream sends the scrollback first, so a view that remounts (a tab
 * switched back to, a thread reopened) replays the session instead of coming
 * up blank. A failed attach reads as an `error` status carrying the reason.
 *
 * Attach streams outlive their views for a few minutes, so a terminal id that
 * was closed and is now being reused finds the old stream still cached, ended
 * on "closed". That stream will never start a shell, so it is re-attached —
 * which opens a fresh one — and its dead buffer is never shown.
 */
export function useAttachedTerminal(input: {
  readonly environmentId: EnvironmentId;
  readonly terminal: TerminalAttachInput;
}): TerminalBufferState {
  const attach = useEnvironmentQuery(
    terminalEnvironment.attach({ environmentId: input.environmentId, input: input.terminal }),
  );
  const [closedAtMount] = useState(() => attach.data?.status === "closed");
  const { refresh } = attach;
  useEffect(() => {
    if (closedAtMount) refresh();
  }, [closedAtMount, refresh]);

  return useMemo(() => {
    const state = attach.data ?? EMPTY_TERMINAL_BUFFER_STATE;
    if (closedAtMount && state.status === "closed") return EMPTY_TERMINAL_BUFFER_STATE;
    return attach.error === null ? state : { ...state, error: attach.error, status: "error" };
  }, [attach.data, attach.error, closedAtMount]);
}
