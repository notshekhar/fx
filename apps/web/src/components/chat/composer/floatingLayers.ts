/** Which popups and inputs own a key press or the focus instead of the composer. */
const COMPOSER_FLOATING_LAYER_SELECTOR = [
  '[data-slot="popover-popup"]',
  '[data-slot="menu-popup"]',
  '[data-slot="select-popup"]',
  '[data-slot="combobox-popup"]',
  '[data-slot="autocomplete-popup"]',
].join(",");

export function isInsideComposerFloatingLayer(element: Element): boolean {
  return element.closest(COMPOSER_FLOATING_LAYER_SELECTOR) !== null;
}

const GLOBAL_SHORTCUT_EDITABLE_SELECTOR = [
  "input",
  "textarea",
  "select",
  '[contenteditable="true"]',
  '[contenteditable="plaintext-only"]',
  '[role="textbox"]',
].join(",");

const GLOBAL_SHORTCUT_FLOATING_LAYER_SELECTOR = [
  '[data-slot="dialog-popup"]:not([data-closed])',
  '[data-slot="alert-dialog-popup"]:not([data-closed])',
  '[data-slot="sheet-popup"]:not([data-closed])',
  '[data-slot="menu-popup"]:not([data-closed])',
  '[data-slot="select-popup"]:not([data-closed])',
  '[data-slot="popover-popup"]:not([data-closed])',
  '[data-slot="combobox-popup"]:not([data-closed])',
  '[data-slot="autocomplete-popup"]:not([data-closed])',
  '[role="dialog"]:not([data-closed])',
].join(",");

export function isEditableShortcutTarget(event: globalThis.KeyboardEvent): boolean {
  const path = event.composedPath();
  if (path.length === 0 && event.target) {
    path.push(event.target);
  }
  if (
    path.some(
      (target) => target instanceof Element && target.closest(GLOBAL_SHORTCUT_EDITABLE_SELECTOR),
    )
  ) {
    return true;
  }
  const activeElement = document.activeElement;
  return (
    activeElement instanceof Element &&
    activeElement.closest(GLOBAL_SHORTCUT_EDITABLE_SELECTOR) !== null
  );
}

/**
 * Whether something in front of the user owns Escape and ⌘↵: a question to
 * answer, a project to pick, or an open menu of the composer's own.
 */
export function hasBlockingOverlay(state: {
  isComposerApprovalState: boolean;
  pendingUserInputCount: number;
  activePendingProgress: object | null;
  projectSelectionRequired: boolean;
  isComposerModelPickerOpen: boolean;
  isStashMenuOpen: boolean;
}): boolean {
  return (
    state.isComposerApprovalState ||
    state.pendingUserInputCount > 0 ||
    state.activePendingProgress !== null ||
    state.projectSelectionRequired ||
    state.isComposerModelPickerOpen ||
    state.isStashMenuOpen
  );
}

/** Whether a dialog, menu or popup anywhere in the app is open. */
export function isFloatingLayerOpen(): boolean {
  return document.querySelector(GLOBAL_SHORTCUT_FLOATING_LAYER_SELECTOR) !== null;
}
