/**
 * How a terminal's buffer state turns into writes on its xterm surface.
 *
 * The attach stream folds every event into one growing buffer (see
 * terminalSession.ts). The view only ever compares the buffer it last painted
 * with the one it has now: growth is appended, anything else — a fresh
 * snapshot after a restart, a cleared screen, a trimmed head — repaints.
 */
import type { TerminalBufferState } from "@loop/runtime/state/terminal";

type TerminalPaint =
  | { readonly kind: "append"; readonly data: string }
  | { readonly kind: "replace"; readonly data: string };

type PaintInput = Pick<TerminalBufferState, "buffer" | "version">;

/**
 * What to write to go from `previous` to `current`; null when nothing changed.
 * A surface that has painted nothing yet (version 0) always gets a full
 * replay, which is where replayed scrollback is cleaned up for a new width.
 */
export function terminalPaint(previous: PaintInput, current: PaintInput): TerminalPaint | null {
  if (current.version === previous.version) return null;
  if (previous.version > 0 && current.buffer.startsWith(previous.buffer)) {
    return { kind: "append", data: current.buffer.slice(previous.buffer.length) };
  }
  return { kind: "replace", data: current.buffer };
}

/**
 * Whether this status change is the shell going away.
 *
 * `synchronized` is the status last acted on, and starts as "closed" when a
 * surface mounts, so attaching to a session that already exited still counts
 * once — while one that is merely "closed" at mount (never started) does not.
 */
export function shouldHandleTerminalExit(
  current: TerminalBufferState["status"],
  synchronized: TerminalBufferState["status"],
  alreadyHandled: boolean,
): boolean {
  return (
    (current === "closed" || current === "exited") && current !== synchronized && !alreadyHandled
  );
}
