import type { KeyboardEvent } from "react";
import { isMacPlatform } from "../../lib/utils";
import type {
  CommandPaletteActionItem,
  CommandPaletteSubmenuItem,
  CommandPaletteView,
} from "../CommandPalette.logic";
import { resolveShortcutCommand, threadJumpIndexFromCommand } from "../../keybindings";
import { showPaletteError } from "./paletteErrors";
import type { PaletteData } from "./usePaletteData";
import type { PaletteView } from "./usePaletteView";
import type { CloneProject } from "./useCloneProject";
import type { PaletteSubmitState } from "./submitState";

function isPrimaryModifierPressed(event: KeyboardEvent<HTMLInputElement>): boolean {
  return isMacPlatform(navigator.platform)
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
}

function runPaletteItem(
  item: CommandPaletteActionItem | CommandPaletteSubmenuItem,
  pushView: PaletteView["pushView"],
  setOpen: (open: boolean) => void,
): void {
  if (item.disabled) {
    return;
  }

  if (item.kind === "submenu") {
    pushView(item);
    return;
  }

  if (!item.keepOpen) {
    setOpen(false);
  }

  void item.run().catch((error: unknown) => {
    showPaletteError(
      "Unable to run command",
      error instanceof Error ? error.message : "An unexpected error occurred.",
    );
  });
}

/** Running a row, and the keys the input handles before the list does. */
export function paletteKeys({
  data,
  view,
  groups: displayedGroups,
  submit,
  clone,
  isSubmenu,
  submitPath,
  setOpen,
}: {
  data: PaletteData;
  view: PaletteView;
  groups: CommandPaletteView["groups"];
  submit: PaletteSubmitState;
  clone: CloneProject;
  isSubmenu: boolean;
  submitPath: () => void;
  setOpen: (open: boolean) => void;
}) {
  const { keybindings } = data;
  const { addProjectCloneFlow, popView, pushView, query } = view;
  const { canSubmitBrowsePath, hasHighlightedBrowseItem } = submit;

  const executeItem = (item: CommandPaletteActionItem | CommandPaletteSubmenuItem) =>
    runPaletteItem(item, pushView, setOpen);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    const command = resolveShortcutCommand(event, keybindings, {
      platform: navigator.platform,
      context: { modelPickerOpen: false },
    });
    if (threadJumpIndexFromCommand(command ?? "") !== null) {
      const matchingItem = displayedGroups
        .flatMap((group) => group.items)
        .find((item) => item.shortcutCommand === command);
      if (matchingItem) {
        event.preventDefault();
        event.stopPropagation();
        executeItem(matchingItem);
        return;
      }
    }

    if (addProjectCloneFlow?.step === "repository" && event.key === "Enter") {
      event.preventDefault();
      void clone.submitAddProjectCloneFlow();
      return;
    }

    const shouldSubmitBrowsePath =
      canSubmitBrowsePath &&
      event.key === "Enter" &&
      (!hasHighlightedBrowseItem || isPrimaryModifierPressed(event));

    if (shouldSubmitBrowsePath) {
      event.preventDefault();
      submitPath();
      return;
    }

    if (event.key === "Backspace" && query === "" && isSubmenu) {
      event.preventDefault();
      popView();
    }
  }

  return { executeItem, handleKeyDown };
}
