import { ChevronDownIcon } from "lucide-react";
import { cn } from "../../../lib/utils";
import { Input } from "../../ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import type { WhenVariableOption } from "../KeybindingsSettings.logic";
import { WhenExpressionBuilder } from "./WhenExpressionBuilder";
import type { KeybindingDraft } from "./useKeybindingDraft";

/** The cells a saved binding and a new one share. */
interface DraftCellProps {
  draft: KeybindingDraft;
  /** What the binding is for, as the controls name it to a screen reader. */
  commandText: string;
}

export function ShortcutInput({
  draft,
  commandText,
  autoFocus,
}: DraftCellProps & { autoFocus?: boolean }) {
  const { keyDraft, isRecording, setDraft, captureKeybinding } = draft;
  return (
    <Input
      data-keybinding-capture=""
      autoFocus={autoFocus}
      aria-label={`Keybinding for ${commandText}`}
      value={isRecording ? "" : keyDraft}
      placeholder={isRecording ? "Press shortcut" : "Unassigned"}
      className={cn(
        "h-7 w-44 rounded-md font-mono text-[12px] sm:h-7",
        isRecording && "border-primary/70 bg-primary/5",
      )}
      onFocus={() => setDraft({ isRecording: true })}
      onBlur={() => setDraft({ isRecording: false })}
      onChange={(event) => setDraft({ keyDraft: event.currentTarget.value })}
      onKeyDown={captureKeybinding}
    />
  );
}

export function WhenCell({
  draft,
  commandText,
  variables,
}: DraftCellProps & { variables: ReadonlyArray<WhenVariableOption> }) {
  const { whenDraft, whenDraftExpression, setDraft } = draft;
  return (
    <div className="pr-4">
      <Popover>
        <PopoverTrigger
          className={cn(
            "inline-flex h-7 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-2.5 text-left font-mono text-[12px] text-foreground shadow-xs/5 outline-none transition-colors hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24",
            !whenDraftExpression && "text-muted-foreground",
          )}
          aria-label={`Edit when clause for ${commandText}`}
        >
          <span className="truncate">{whenDraftExpression || "Always"}</span>
          <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={6}>
          <WhenExpressionBuilder
            value={whenDraft}
            variables={variables}
            onChange={(nextWhenDraft) => setDraft({ whenDraft: nextWhenDraft })}
            onValidityChange={(nextIsValid) => setDraft({ isWhenDraftValid: nextIsValid })}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
