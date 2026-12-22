import { CircleXIcon, PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import type { KeybindingWhenNode } from "@loop/contracts";
import { cn } from "../../../lib/utils";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import {
  parseWhenExpressionDraft,
  unknownWhenVariables,
  whenAstToExpression,
  type WhenVariableOption,
} from "../KeybindingsSettings.logic";
import { defaultWhenCondition, defaultWhenGroup } from "./whenExpression";
import { UnknownWhenVariableWarning } from "./KeybindingWarnings";
import { WhenExpressionNodeEditor } from "./WhenExpressionNodeEditor";

function AddButtons({
  addVariant,
  onAddCondition,
  onAddGroup,
}: {
  addVariant?: "outline";
  onAddCondition: () => void;
  onAddGroup: () => void;
}) {
  return (
    <>
      <Button
        type="button"
        variant={addVariant}
        size="xs"
        className="h-7 sm:h-7"
        onClick={onAddCondition}
      >
        <PlusIcon className="size-3.5" />
        Condition
      </Button>
      <Button
        type="button"
        variant="outline"
        size="xs"
        className="h-7 sm:h-7"
        onClick={onAddGroup}
      >
        <PlusIcon className="size-3.5" />
        Group
      </Button>
    </>
  );
}

/** The clause as text. It keeps what is typed even while that does not parse. */
function useExpressionDraft({ value, onChange, onValidityChange }: WhenExpressionBuilderProps) {
  const expression = whenAstToExpression(value);
  const [expressionDraft, setExpressionDraft] = useState(expression);
  const parseResult = useMemo(() => parseWhenExpressionDraft(expressionDraft), [expressionDraft]);
  const parseError = parseResult.ok ? null : parseResult.message;
  const unknownIdentifiers = parseResult.ok ? unknownWhenVariables(parseResult.value) : [];

  const updateExpressionDraft = (nextExpression: string) => {
    setExpressionDraft(nextExpression);
    const nextResult = parseWhenExpressionDraft(nextExpression);
    onValidityChange?.(nextResult.ok);
    if (nextResult.ok) {
      onChange(nextResult.value);
    }
  };

  const updateExpressionValue = (nextValue: KeybindingWhenNode | undefined) => {
    setExpressionDraft(whenAstToExpression(nextValue));
    onValidityChange?.(true);
    onChange(nextValue);
  };

  const addRootCondition = () => {
    if (!value) {
      updateExpressionValue(defaultWhenCondition());
      return;
    }
    updateExpressionValue({ type: "and", left: value, right: defaultWhenCondition() });
  };

  const addRootGroup = () => {
    const group = defaultWhenGroup("or");
    if (!value) {
      updateExpressionValue(group);
      return;
    }
    updateExpressionValue({ type: "and", left: value, right: group });
  };

  return {
    expressionDraft,
    parseError,
    unknownIdentifiers,
    updateExpressionDraft,
    updateExpressionValue,
    addRootCondition,
    addRootGroup,
  };
}

function ExpressionInput({
  value: expressionDraft,
  onChange: updateExpressionDraft,
  parseError,
  unknownIdentifiers,
}: {
  value: string;
  onChange: (next: string) => void;
  parseError: string | null;
  unknownIdentifiers: ReadonlyArray<string>;
}) {
  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Input
          value={expressionDraft}
          onChange={(event) => updateExpressionDraft(event.currentTarget.value)}
          placeholder="Always"
          aria-invalid={Boolean(parseError)}
          aria-label="When expression"
          className={cn(
            "h-7 rounded-md font-mono text-[12px] leading-7 sm:h-7 sm:leading-7",
            unknownIdentifiers.length > 0 && "pr-9",
            parseError && "border-destructive/70 focus-visible:border-destructive",
          )}
        />
        {unknownIdentifiers.length > 0 ? (
          <span className="absolute inset-y-0 right-2 flex items-center">
            <UnknownWhenVariableWarning identifiers={unknownIdentifiers} />
          </span>
        ) : null}
      </div>
      {parseError ? (
        <div className="flex items-center gap-1.5 text-[11px] text-destructive">
          <CircleXIcon className="size-3.5" />
          {parseError}
        </div>
      ) : null}
    </div>
  );
}

interface WhenExpressionBuilderProps {
  value: KeybindingWhenNode | undefined;
  variables: ReadonlyArray<WhenVariableOption>;
  onChange: (value: KeybindingWhenNode | undefined) => void;
  onValidityChange?: (valid: boolean) => void;
}

export function WhenExpressionBuilder(props: WhenExpressionBuilderProps) {
  const { value, variables } = props;
  const draft = useExpressionDraft(props);
  const { parseError, updateExpressionValue, addRootCondition, addRootGroup } = draft;

  return (
    <div className="w-[min(34rem,calc(100vw-2rem))] space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium text-foreground">When</div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <AddButtons
            addVariant="outline"
            onAddCondition={addRootCondition}
            onAddGroup={addRootGroup}
          />
        </div>
      </div>

      <ExpressionInput
        value={draft.expressionDraft}
        onChange={draft.updateExpressionDraft}
        parseError={parseError}
        unknownIdentifiers={draft.unknownIdentifiers}
      />

      <div className="relative">
        {value ? (
          <WhenExpressionNodeEditor
            node={value}
            variables={variables}
            onChange={updateExpressionValue}
            onRemove={() => updateExpressionValue(undefined)}
          />
        ) : (
          <div className="rounded-md border border-dashed border-border/80 bg-muted/15 p-3">
            <div className="flex flex-wrap gap-2">
              <AddButtons onAddCondition={addRootCondition} onAddGroup={addRootGroup} />
            </div>
          </div>
        )}
        {parseError ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg border border-destructive/30 bg-background/75 p-4 text-center text-xs text-destructive backdrop-blur-[1px]">
            Fix the expression above to continue editing visually.
          </div>
        ) : null}
      </div>
    </div>
  );
}
