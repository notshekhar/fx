/**
 * Whether the caret is in an input with something written in it. Then ⌘↓ and
 * ⌘L are the editor's (to the end, select the line); in an empty one they
 * follow the reply and lift the input, as its hint says.
 */
export function isEditingPrompt(): boolean {
  const input = document.activeElement?.closest('[data-testid="composer-editor"]');
  if (!input) return false;
  return Boolean(input.textContent) || input.querySelector("[data-lexical-decorator]") !== null;
}
