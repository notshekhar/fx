import { useMemo } from "react";
import { ScrollArea } from "../../ui/scroll-area";
import {
  buildWhenVariableOptions,
  type KeybindingCommandOption,
  type KeybindingRow,
} from "../KeybindingsSettings.logic";
import { KeybindingTableRow } from "./KeybindingTableRow";
import { NewKeybindingTableRow } from "./NewKeybindingTableRow";
import { useKeybindingEdits } from "./useKeybindingEdits";

export function KeybindingsTable({
  rows,
  commandOptions,
  edits,
  isAddingBinding,
  onCancelAdding,
}: {
  rows: ReadonlyArray<KeybindingRow>;
  commandOptions: ReadonlyArray<KeybindingCommandOption>;
  edits: ReturnType<typeof useKeybindingEdits>;
  isAddingBinding: boolean;
  onCancelAdding: () => void;
}) {
  const { savingCommand, saveKeybinding, removeKeybinding, resetKeybinding } = edits;
  const whenVariables = useMemo(() => buildWhenVariableOptions(), []);

  return (
    <ScrollArea
      chainVerticalScroll
      scrollFade
      hideScrollbars
      className="w-full max-w-full rounded-none"
    >
      <div className="grid min-w-[680px] grid-cols-[minmax(190px,1.1fr)_minmax(220px,0.85fr)_minmax(210px,1fr)_60px] border-b border-border/70 bg-muted/25 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
        <div>Command</div>
        <div>Keybinding</div>
        <div>When</div>
        <div>Status</div>
      </div>
      <div className="min-w-[680px] divide-y divide-border/60">
        {isAddingBinding ? (
          <NewKeybindingTableRow
            commandOptions={commandOptions}
            allRows={rows}
            variables={whenVariables}
            isSaving={savingCommand !== null}
            onSave={saveKeybinding}
              onCancel={onCancelAdding}
          />
        ) : null}
        {rows.map((row) => (
          <KeybindingTableRow
            key={row.id}
            row={row}
            allRows={rows}
            variables={whenVariables}
            isSaving={savingCommand === row.command}
            onSave={saveKeybinding}
            onReset={resetKeybinding}
            onRemove={removeKeybinding}
          />
        ))}
        {rows.length === 0 && !isAddingBinding ? (
          <div className="px-4 py-12 text-center text-sm text-muted-foreground">
            No keybindings match your search.
          </div>
        ) : null}
      </div>
    </ScrollArea>
  );
}
