/**
 * True when keyboard focus is inside a terminal tab (xterm's hidden textarea).
 *
 * The global shortcut handlers pass this as the `terminalFocus` context, so a
 * binding marked `!terminalFocus` steps aside and the shell gets the chord.
 * `data-terminal-view` is set by terminal/TerminalView.
 */
export function isTerminalFocused(): boolean {
  const activeElement = document.activeElement;
  if (!(activeElement instanceof HTMLElement)) return false;
  if (!activeElement.isConnected) return false;
  return activeElement.closest("[data-terminal-view]") !== null;
}
