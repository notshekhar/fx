import { XIcon } from "lucide-react";
import { useState } from "react";
import type { KeybindingCommand, ServerUpsertKeybindingInput } from "@loop/contracts";
import { Button } from "../../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import {
  commandLabel,
  type KeybindingCommandOption,
  keybindingConflictLabels,
  type KeybindingRow,
  type WhenVariableOption,
} from "../KeybindingsSettings.logic";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { KeybindingConflictWarning } from "./KeybindingWarnings";
import { useKeybindingDraft } from "./useKeybindingDraft";
import { ShortcutInput, WhenCell } from "./KeybindingCells";

function CommandSelect({
  value: commandDraft,
  onChange: setCommandDraft,
  commandOptions,
}: {
  value: KeybindingCommand | "";
  onChange: (command: KeybindingCommand) => void;
  commandOptions: ReadonlyArray<KeybindingCommandOption>;
}) {
  return (
    <Select
      value={commandDraft}
      onValueChange={(value) => setCommandDraft(value as KeybindingCommand)}
    >
      <SelectTrigger
        size="xs"
        className="h-7 min-h-7 w-full max-w-60 rounded-md text-xs sm:h-7"
      >
        <SelectValue placeholder="Command" />
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        matchTriggerWidth={false}
        className="max-h-72 w-fit min-w-56"
      >
        {commandOptions.map((command) => (
          <SelectItem key={command} value={command} className="min-h-7 w-full py-1 text-[12px]">
            <span className="truncate">{commandLabel(command)}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function CancelButton({ isSaving, onCancel }: { isSaving: boolean; onCancel: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-7 text-muted-foreground hover:text-foreground sm:size-7"
            disabled={isSaving}
            aria-label="Cancel new keybinding"
            onClick={onCancel}
          />
        }
      >
        <XIcon className="size-3.5" />
      </TooltipTrigger>
      <TooltipPopup side="top">Cancel</TooltipPopup>
    </Tooltip>
  );
}

export function NewKeybindingTableRow({
  commandOptions,
  allRows,
  variables,
  isSaving,
  onSave,
  onCancel,
}: {
  commandOptions: ReadonlyArray<KeybindingCommandOption>;
  allRows: ReadonlyArray<KeybindingRow>;
  variables: ReadonlyArray<WhenVariableOption>;
  isSaving: boolean;
  onSave: (input: ServerUpsertKeybindingInput) => void;
  onCancel: () => void;
}) {
  const [commandDraft, setCommandDraft] = useState<KeybindingCommand | "">("");
  const draft = useKeybindingDraft(null);
  const { keyDraft, whenDraftExpression, isWhenDraftValid } = draft;
  const conflictLabels = keybindingConflictLabels(allRows, {
    rowId: "new",
    key: keyDraft,
    when: whenDraftExpression,
  });
  const commandLabelText = commandDraft ? commandLabel(commandDraft) : "new keybinding";

  const save = () => {
    if (!commandDraft) return;
    onSave({
      command: commandDraft,
      key: keyDraft,
      ...(whenDraftExpression.trim().length > 0 ? { when: whenDraftExpression } : {}),
    });
  };

  return (
    <div className="grid grid-cols-[minmax(190px,1.1fr)_minmax(220px,0.85fr)_minmax(210px,1fr)_60px] items-center px-4 py-1.5 text-sm even:bg-muted/15 hover:bg-accent/40">
      <div className="min-w-0 pr-4">
        <CommandSelect
          value={commandDraft}
          onChange={setCommandDraft}
          commandOptions={commandOptions}
        />
      </div>
      <div className="flex min-w-0 items-center gap-2 pr-4">
        <ShortcutInput draft={draft} commandText={commandLabelText} />
        <Button
          size="xs"
          className="h-7 sm:h-7"
          disabled={isSaving || !commandDraft || keyDraft.trim().length === 0 || !isWhenDraftValid}
          onClick={save}
        >
          {isSaving ? "Saving" : "Save"}
        </Button>
      </div>
      <WhenCell draft={draft} commandText={commandLabelText} variables={variables} />
      <div className="flex items-center justify-end gap-1">
        <KeybindingConflictWarning labels={conflictLabels} />
        <CancelButton isSaving={isSaving} onCancel={onCancel} />
      </div>
    </div>
  );
}
