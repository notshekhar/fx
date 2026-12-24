/**
 * Whether the keyboard is in the database or API panel. Their editors and
 * tables have their own ⌘S, ⌘L and ⌘↓, which the chat's window-wide shortcuts
 * would otherwise take first.
 */
export function isWorkbenchFocused(): boolean {
  return document.activeElement?.closest("[data-workbench]") != null;
}
