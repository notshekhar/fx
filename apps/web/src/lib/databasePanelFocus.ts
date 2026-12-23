/**
 * Whether the keyboard is in the database panel. Its editor and grid have
 * their own ⌘S, ⌘L and ⌘↓, which the chat's window-wide shortcuts would
 * otherwise take first.
 */
export function isDatabasePanelFocused(): boolean {
  return document.activeElement?.closest("[data-database-panel]") != null;
}
