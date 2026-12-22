import { MinusIcon, PlusIcon } from "lucide-react";
import type { KeybindingWhenNode } from "@loop/contracts";
import { cn } from "../../../lib/utils";
import { Button } from "../../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import { Toggle } from "../../ui/toggle";
import {
  isKnownWhenVariable,
  whenAstToExpression,
  type WhenVariableOption,
} from "../KeybindingsSettings.logic";
import {
  type BooleanOperator,
  conditionParts,
  flattenWhenChildren,
  setConditionIdentifier,
  setConditionNegated,
  whenGroupEdits,
} from "./whenExpression";
import { UnknownWhenVariableWarning } from "./KeybindingWarnings";

function WhenVariableSelect({
  value,
  variables,
  unknownIdentifiers,
  onChange,
}: {
  value: string;
  variables: ReadonlyArray<WhenVariableOption>;
  unknownIdentifiers?: ReadonlyArray<string>;
  onChange: (value: string) => void;
}) {
  const selected = variables.find((option) => option === value);
  const options =
    selected || variables.some((option) => option === value) ? variables : [value, ...variables];

  return (
    <Select value={value} onValueChange={(nextValue) => nextValue && onChange(nextValue)}>
      <SelectTrigger
        size="xs"
        className="h-7 min-h-7 min-w-0 flex-1 rounded-md font-mono text-xs sm:h-7"
      >
        <SelectValue placeholder="Condition" className="leading-7" />
        {unknownIdentifiers && unknownIdentifiers.length > 0 ? (
          <UnknownWhenVariableWarning identifiers={unknownIdentifiers} focusable={false} />
        ) : null}
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        matchTriggerWidth={false}
        popupClassName="w-fit"
        className="max-h-72 w-fit min-w-44"
      >
        {options.map((option) => (
          <SelectItem
            key={option}
            value={option}
            className="min-h-7 w-full py-1 font-mono text-[12px]"
          >
            <span className="truncate">{option}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface NodeEditorProps {
  node: KeybindingWhenNode;
  variables: ReadonlyArray<WhenVariableOption>;
  depth?: number;
  onChange: (node: KeybindingWhenNode) => void;
  onRemove?: () => void;
}

function WhenConditionEditor({
  node,
  condition,
  variables,
  onChange,
  onRemove,
}: NodeEditorProps & {
  condition: { identifier: string; negated: boolean };
}) {
  const unknownIdentifiers = isKnownWhenVariable(condition.identifier)
    ? []
    : [condition.identifier];

  return (
    <div className="flex items-center gap-2 rounded-md border border-border/70 bg-background/60 px-2 py-2">
      <Toggle
        pressed={condition.negated}
        onPressedChange={(pressed) => onChange(setConditionNegated(node, pressed))}
        aria-label={`Negate ${condition.identifier}`}
        variant="outline"
        size="xs"
        className="h-7 min-w-10 px-2 text-[11px] sm:h-7"
      >
        Not
      </Toggle>
      <WhenVariableSelect
        value={condition.identifier}
        variables={variables}
        unknownIdentifiers={unknownIdentifiers}
        onChange={(value) => onChange(setConditionIdentifier(node, value))}
      />
      {onRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-7 sm:size-7"
          aria-label="Remove condition"
          onClick={onRemove}
        >
          <MinusIcon className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

function WhenNegatedGroupEditor({
  node,
  variables,
  depth = 0,
  onChange,
  onRemove,
}: NodeEditorProps & {
  node: Extract<KeybindingWhenNode, { type: "not" }>;
}) {
  return (
    <div
      className={cn(
        "space-y-2 rounded-lg border border-border/70 bg-muted/20 p-2",
        depth > 0 && "border-border/50 bg-background/50",
      )}
    >
      <div className="flex items-center gap-2">
        <Toggle
          pressed
          onPressedChange={(pressed) => onChange(pressed ? node : node.node)}
          aria-label="Negate group"
          variant="outline"
          size="xs"
          className="h-7 min-w-10 px-2 text-[11px] sm:h-7"
        >
          Not
        </Toggle>
        {onRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ml-auto size-7 sm:size-7"
            aria-label="Remove negated group"
            onClick={onRemove}
          >
            <MinusIcon className="size-3.5" />
          </Button>
        ) : null}
      </div>
      <div className="relative pl-4">
        <span className="absolute top-0 bottom-0 left-1.5 w-px bg-border/70" aria-hidden />
        <span className="absolute top-4 left-1.5 h-px w-2.5 bg-border/70" aria-hidden />
        <WhenExpressionNodeEditor
          node={node.node}
          variables={variables}
          depth={depth + 1}
          onChange={(next) => onChange({ type: "not", node: next })}
        />
      </div>
    </div>
  );
}

function WhenGroupToolbar({
  operator,
  edits,
  onRemove,
}: {
  operator: BooleanOperator;
  edits: ReturnType<typeof whenGroupEdits>;
  onRemove: (() => void) | undefined;
}) {
  const { setOperator, addCondition, addGroup } = edits;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={operator} onValueChange={(value) => setOperator(value as BooleanOperator)}>
        <SelectTrigger size="xs" className="h-7 min-h-7 w-24 rounded-md text-xs sm:h-7">
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          alignItemWithTrigger={false}
          matchTriggerWidth={false}
          popupClassName="w-fit"
          className="w-fit min-w-24"
        >
          <SelectItem value="and" className="min-h-7 py-1 font-mono text-[12px]">
            and
          </SelectItem>
          <SelectItem value="or" className="min-h-7 py-1 font-mono text-[12px]">
            or
          </SelectItem>
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="outline"
        size="xs"
        className="h-7 sm:h-7"
        onClick={addCondition}
      >
        <PlusIcon className="size-3.5" />
        Condition
      </Button>
      <Button type="button" variant="outline" size="xs" className="h-7 sm:h-7" onClick={addGroup}>
        <PlusIcon className="size-3.5" />
        Group
      </Button>
      {onRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ml-auto size-7 sm:size-7"
          aria-label="Remove group"
          onClick={onRemove}
        >
          <MinusIcon className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

/** Two of the same condition can sit in one group, so a repeat gets a counter in its key. */
function keyedChildren(children: readonly KeybindingWhenNode[]) {
  const childKeyCounts = new Map<string, number>();
  return children.map((child) => {
    const baseKey = `${child.type}-${whenAstToExpression(child)}`;
    const count = childKeyCounts.get(baseKey) ?? 0;
    childKeyCounts.set(baseKey, count + 1);
    return { child, key: count === 0 ? baseKey : `${baseKey}-${count}` };
  });
}

function WhenGroupEditor({
  node,
  variables,
  depth = 0,
  onChange,
  onRemove,
}: NodeEditorProps) {
  const operator: BooleanOperator = node.type === "or" ? "or" : "and";
  const children = flattenWhenChildren(node, operator);
  const edits = whenGroupEdits({ children, operator, onChange });

  return (
    <div
      className={cn(
        "space-y-2 rounded-lg border border-border/60 bg-muted/10 p-2",
        depth > 0 && "border-border/70 bg-background/55",
      )}
    >
      <WhenGroupToolbar operator={operator} edits={edits} onRemove={onRemove} />
      <div className="space-y-2">
        {keyedChildren(children).map(({ child, key }) => (
          <div key={key} className="relative pl-4">
            <span
              className={cn(
                "absolute top-0 bottom-0 left-1.5 w-px",
                depth === 0 ? "bg-border" : "bg-border/70",
              )}
              aria-hidden
            />
            <span
              className={cn(
                "absolute top-4 left-1.5 h-px w-2.5",
                depth === 0 ? "bg-border" : "bg-border/70",
              )}
              aria-hidden
            />
            <WhenExpressionNodeEditor
              node={child}
              variables={variables}
              depth={depth + 1}
              onChange={(next) => edits.updateChild(child, next)}
              onRemove={() => edits.removeChild(child)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** One node of the when clause: a condition, a negated group, or a group of nodes. */
export function WhenExpressionNodeEditor(props: NodeEditorProps) {
  const { node, ...rest } = props;
  const condition = conditionParts(node);
  if (condition) return <WhenConditionEditor {...props} condition={condition} />;
  if (node.type === "not") return <WhenNegatedGroupEditor {...rest} node={node} />;
  return <WhenGroupEditor {...props} />;
}
