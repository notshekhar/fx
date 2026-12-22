import { EllipsisIcon } from "lucide-react";
import type { ServerUpsertKeybindingInput } from "@loop/contracts";
import { formatShortcutLabel } from "../../../keybindings";
import { Button } from "../../ui/button";
import { Kbd, KbdGroup } from "../../ui/kbd";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import {
  commandLabel,
  keybindingConflictLabels,
  type KeybindingRow,
  type WhenVariableOption,
} from "../KeybindingsSettings.logic";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { KeybindingConflictWarning } from "./KeybindingWarnings";
import { useKeybindingDraft } from "./useKeybindingDraft";
import { ShortcutInput, WhenCell } from "./KeybindingCells";
import { rowKeybindingTarget } from "./useKeybindingEdits";

function KeybindingPill({ value }: { value: string }) {
  const parts = value.split("+");
  return (
    <KbdGroup className="bg-transparent p-0 shadow-none">
      {parts.map((part) => (
        <Kbd key={part} className="min-w-6 justify-center px-1.5">
          {part === "mod"
            ? navigator.platform.toLowerCase().includes("mac")
              ? "⌘"
              : "Ctrl"
            : part === "shift"
              ? "⇧"
              : part === "alt"
                ? navigator.platform.toLowerCase().includes("mac")
                  ? "⌥"
                  : "Alt"
                : part === "ctrl"
                  ? "⌃"
                  : part.length === 1
                    ? part.toUpperCase()
                    : part}
        </Kbd>
      ))}
    </KbdGroup>
  );
}

function CommandCell({ command }: { command: KeybindingRow["command"] }) {
  return (
    <div className="min-w-0 pr-4">
      <div className="flex min-w-0 items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger
            render={
              <div
                aria-label={command}
                className="truncate text-[13px] font-medium text-foreground"
              />
            }
          >
            {commandLabel(command)}
          </TooltipTrigger>
          <TooltipPopup side="top">{command}</TooltipPopup>
        </Tooltip>
      </div>
    </div>
  );
}

function RowActions({
  row,
  isSaving,
  onReset,
  onRemove,
}: Pick<KeybindingTableRowProps, "row" | "isSaving" | "onReset" | "onRemove">) {
  const canReset = row.source === "Custom" && row.defaultKey !== null;
  const canRemove = row.source !== "Default";
  const hasRowActions = canReset || canRemove;
  if (!hasRowActions) return null;

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-7 text-muted-foreground hover:text-foreground sm:size-7"
            disabled={isSaving}
            aria-label={`Actions for ${commandLabel(row.command)}`}
          />
        }
      >
        <EllipsisIcon className="size-3.5" />
      </MenuTrigger>
      <MenuPopup align="end" className="min-w-36">
        {canReset ? (
          <MenuItem disabled={isSaving} onClick={() => onReset(row)}>
            Reset to default
          </MenuItem>
        ) : null}
        {canRemove ? (
          <MenuItem variant="destructive" disabled={isSaving} onClick={() => onRemove(row)}>
            Remove
          </MenuItem>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

interface KeybindingTableRowProps {
  row: KeybindingRow;
  allRows: ReadonlyArray<KeybindingRow>;
  variables: ReadonlyArray<WhenVariableOption>;
  isSaving: boolean;
  onSave: (input: ServerUpsertKeybindingInput) => void;
  onReset: (row: KeybindingRow) => void;
  onRemove: (row: KeybindingRow) => void;
}

export function KeybindingTableRow({
  row,
  allRows,
  variables,
  isSaving,
  onSave,
  onReset,
  onRemove,
}: KeybindingTableRowProps) {
  const draft = useKeybindingDraft(row);
  const { keyDraft, whenDraftExpression, isRecording, isWhenDraftValid, setDraft } = draft;
  const isDirty = keyDraft !== row.key || whenDraftExpression !== row.when;
  const displayShortcut = formatShortcutLabel(row.binding.shortcut);
  const showPill = !isRecording && keyDraft === row.key && row.key.length > 0 && !isDirty;
  const conflictLabels = keybindingConflictLabels(allRows, {
    rowId: row.id,
    key: keyDraft,
    when: whenDraftExpression,
  });

  const save = () => {
    onSave({
      command: row.command,
      key: keyDraft,
      when: whenDraftExpression.trim().length > 0 ? whenDraftExpression : undefined,
      replace: rowKeybindingTarget(row),
    });
  };

  return (
    <div className="grid grid-cols-[minmax(190px,1.1fr)_minmax(220px,0.85fr)_minmax(210px,1fr)_60px] items-center px-4 py-1.5 text-sm even:bg-muted/15 hover:bg-accent/40">
      <CommandCell command={row.command} />
      <div className="flex min-w-0 items-center gap-2 pr-4">
        {showPill ? (
          <button
            type="button"
            onClick={() => setDraft({ isRecording: true })}
            aria-label={`Edit shortcut for ${commandLabel(row.command)}`}
            className="group inline-flex h-7 items-center gap-1.5 rounded-md border border-transparent px-1.5 outline-none transition-colors hover:border-border/70 hover:bg-background focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24"
          >
            <KeybindingPill value={row.key} />
            <span className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground/0 transition-opacity group-hover:text-muted-foreground/80 group-focus-visible:text-muted-foreground/80">
              Edit
            </span>
          </button>
        ) : (
          <ShortcutInput
            draft={draft}
            commandText={commandLabel(row.command)}
            autoFocus={isRecording}
          />
        )}
        {isDirty ? (
          <Button
            size="xs"
            className="h-7 sm:h-7"
            disabled={isSaving || keyDraft.trim().length === 0 || !isWhenDraftValid}
            onClick={save}
          >
            {isSaving ? "Saving" : "Save"}
          </Button>
        ) : null}
      </div>
      <WhenCell draft={draft} commandText={commandLabel(row.command)} variables={variables} />
      <div className="flex items-center justify-end gap-1">
        <KeybindingConflictWarning labels={conflictLabels} />
        <RowActions row={row} isSaving={isSaving} onReset={onReset} onRemove={onRemove} />
        <span className="sr-only">{displayShortcut}</span>
      </div>
    </div>
  );
}
