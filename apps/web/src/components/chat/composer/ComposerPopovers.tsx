import { ComposerCommandMenu } from "../ComposerCommandMenu";
import { ComposerStashBadge } from "../ComposerStashBadge";
import { ComposerStashMenu } from "../ComposerStashMenu";
import { ComposerCommandMenuLayer } from "./ComposerCommandMenuLayer";
import type { ComposerPartsProps } from "./composerParts";

/** The stash's badge and menu, and the menu a `/`, `@`, `#` or `$` opens. */
export function ComposerPopovers({
  composer,
  anchor,
}: ComposerPartsProps & { anchor: HTMLElement | null }) {
  const { props, input, menu, selection, stash, status } = composer;
  const { composerTrigger } = input;
  const { composerMenuOpen } = menu;
  const { isStashMenuOpen, stashPulse, stashQueue } = stash;
  const { isComposerApprovalState } = status;
  return (
    <>
      <ComposerStashBadge
        count={stashQueue.length}
        pulseKey={stashPulse.key}
        pulsing={stashPulse.active}
        menuOpen={isStashMenuOpen}
        onToggleMenu={stash.toggleStashMenu}
      />

      {isStashMenuOpen && !composerMenuOpen && !isComposerApprovalState && (
        <ComposerCommandMenuLayer anchor={anchor}>
          <ComposerStashMenu
            entries={stashQueue}
            onRestore={stash.restoreStashEntry}
            onDelete={stash.deleteStashEntry}
            onClose={stash.closeStashMenu}
          />
        </ComposerCommandMenuLayer>
      )}

      {composerMenuOpen && !isComposerApprovalState && (
        <ComposerCommandMenuLayer anchor={anchor}>
          <ComposerCommandMenu
            items={menu.composerMenuItems}
            resolvedTheme={props.resolvedTheme}
            isLoading={menu.isComposerMenuLoading}
            triggerKind={menu.composerTriggerKind}
            groupSlashCommandSections={
              composerTrigger?.kind === "slash-command" && composerTrigger.query.trim().length === 0
            }
            emptyStateText={menu.composerMenuEmptyState}
            activeItemId={menu.activeComposerMenuItem?.id ?? null}
            onHighlightedItemChange={selection.onComposerMenuItemHighlighted}
            onSelect={selection.onSelectComposerItem}
          />
        </ComposerCommandMenuLayer>
      )}
    </>
  );
}
