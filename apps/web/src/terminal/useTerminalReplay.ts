import type { TerminalBufferState } from "@loop/runtime/state/terminal";
import { useEffect, useEffectEvent, useRef } from "react";

import { shouldHandleTerminalExit, terminalPaint } from "./replay";
import type { TerminalSurface } from "./xterm/surface";

/** A line from the app itself, set apart from the shell's own output. */
export function writeSystemMessage(surface: TerminalSurface, message: string): void {
  surface.write(`\r\n[terminal] ${message}\r\n`);
}

const NOTHING_PAINTED: Pick<TerminalBufferState, "buffer" | "version" | "error"> = {
  buffer: "",
  version: 0,
  error: null,
};

/**
 * Keeps `surface` showing `session`: the scrollback on first paint, then each
 * new chunk, and a repaint whenever the session was replaced. When the shell
 * goes away `onExited` runs once.
 *
 * A new surface (a remount after switching tabs or threads) starts from
 * nothing, so it replays the whole buffer — that is what keeps a reopened
 * terminal from coming up blank.
 */
export function useTerminalReplay(
  surface: TerminalSurface | null,
  session: TerminalBufferState,
  onExited: () => void,
): void {
  const painted = useRef<{ surface: TerminalSurface | null; state: typeof NOTHING_PAINTED }>({
    surface: null,
    state: NOTHING_PAINTED,
  });
  const exit = useRef({ synchronized: "closed" as TerminalBufferState["status"], handled: false });
  const handleExited = useEffectEvent(onExited);

  useEffect(() => {
    if (!surface) return;
    if (painted.current.surface !== surface) {
      painted.current = { surface, state: NOTHING_PAINTED };
      exit.current = { synchronized: "closed", handled: false };
    }
    paintSession(surface, painted.current.state, session);
    painted.current.state = session;

    const { synchronized, handled } = exit.current;
    if (session.status === "running") {
      exit.current = { synchronized: "running", handled: false };
    } else if (shouldHandleTerminalExit(session.status, synchronized, handled)) {
      exit.current = { synchronized: session.status, handled: true };
      writeSystemMessage(
        surface,
        session.status === "closed" ? "Terminal closed" : "Process exited",
      );
      handleExited();
    } else {
      exit.current = { synchronized: session.status, handled };
    }
  }, [session, surface]);
}

function paintSession(
  surface: TerminalSurface,
  previous: typeof NOTHING_PAINTED,
  current: TerminalBufferState,
): void {
  const paint = terminalPaint(previous, current);
  if (paint !== null) {
    if (paint.kind === "append") surface.write(paint.data);
    else surface.resetAndWrite(paint.data);
    surface.clearSelection();
  }
  // An attach that failed outright never advances the version, so the error
  // is checked on its own rather than only alongside new output.
  if (current.error !== null && current.error !== previous.error) {
    writeSystemMessage(surface, current.error);
  }
}
