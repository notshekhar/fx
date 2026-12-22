/**
 * Window-event bus for terminal actions raised outside the terminal itself —
 * the command palette's "New terminal" and the terminal keybindings, which
 * ChatView resolves — so they reach whoever owns them without prop drilling:
 * the thread's terminals hook takes new/next/previous (they cross tabs), the
 * terminal panel showing takes the rest (they act on its active pane).
 */
export const TERMINAL_ACTIONS = ["new", "split", "splitVertical", "close", "restart", "next", "previous"] as const;
export type TerminalAction = (typeof TERMINAL_ACTIONS)[number];

const EVENT_NAME = "oren:terminal-action";

export function dispatchTerminalAction(action: TerminalAction): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<TerminalAction>(EVENT_NAME, { detail: action }));
}

export function subscribeTerminalAction(listener: (action: TerminalAction) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (isTerminalAction(detail)) listener(detail);
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}

function isTerminalAction(value: unknown): value is TerminalAction {
  return (TERMINAL_ACTIONS as readonly unknown[]).includes(value);
}

/** `terminal.split` → `split`: the keybinding commands this bus carries. */
export function terminalActionOfCommand(command: string): TerminalAction | null {
  if (!command.startsWith("terminal.")) return null;
  const action = command.slice("terminal.".length);
  return isTerminalAction(action) ? action : null;
}
