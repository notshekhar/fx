/**
 * Window-event bus for terminal actions raised outside the thread view — the
 * command palette's "New terminal" — so they reach ChatView, which knows the
 * thread and its project folder, without prop drilling.
 */
export type TerminalAction = "new";

const EVENT_NAME = "fx:terminal-action";

export function dispatchTerminalAction(action: TerminalAction): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<TerminalAction>(EVENT_NAME, { detail: action }));
}

export function subscribeTerminalAction(listener: (action: TerminalAction) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<TerminalAction>).detail;
    if (detail === "new") listener(detail);
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
