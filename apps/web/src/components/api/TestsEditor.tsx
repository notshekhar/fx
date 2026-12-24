/** What a response must be like: simple checks as rows, and anything else as a script. */
import { type Assertion, isUnary, OPERATORS, type RequestDraft } from "@oren/api-client";
import { XIcon } from "lucide-react";

import { PickSelect } from "../automation/fields";
import { Checkbox } from "../ui/checkbox";
import { CodeEditor } from "./editor/CodeEditor";
import { CodeField } from "./editor/CodeField";
import { languageExtension } from "./editor/languages";
import { PartTitle } from "./RowTable";

const OPERATOR_LABELS: Readonly<Partial<Record<string, string>>> = {
  eq: "is",
  neq: "isn't",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  in: "is one of",
  notIn: "isn't one of",
  contains: "contains",
  notContains: "doesn't contain",
  length: "has length",
  matches: "matches",
  notMatches: "doesn't match",
  startsWith: "starts with",
  endsWith: "ends with",
  between: "is between",
  isEmpty: "is empty",
  isNotEmpty: "isn't empty",
  isNull: "is null",
  isUndefined: "is missing",
  isDefined: "is there",
  isTruthy: "is truthy",
  isFalsy: "is falsy",
  isJson: "is JSON",
  isNumber: "is a number",
  isString: "is text",
  isBoolean: "is true or false",
  isArray: "is a list",
};

const OPTIONS = OPERATORS.map((value) => ({ value: value as string, label: OPERATOR_LABELS[value] ?? value }));
const NEW: Assertion = { expression: "", operator: "eq", value: "", enabled: true };

function AssertionRow({ assertion, isNew, onChange, onRemove }: { assertion: Assertion; isNew: boolean; onChange: (assertion: Assertion) => void; onRemove: () => void }) {
  const { expression, operator, value, enabled } = assertion;
  return (
    <div className="group/line flex h-8 items-center gap-1.5 border-border/50 border-b pr-1 pl-2">
      <Checkbox aria-label="Check this" checked={enabled} className={isNew ? "invisible sm:size-3.5" : "sm:size-3.5"} onCheckedChange={(next) => onChange({ ...assertion, enabled: next })} />
      <CodeField highlight={languageExtension("javascript")} label="What to check" placeholder={isNew ? "res.status" : ""} value={expression} onChange={(next) => onChange({ ...assertion, expression: next })} />
      <PickSelect className="h-6 min-h-0 w-32 min-w-0 shrink-0 text-xs sm:min-h-6" label="How" options={OPTIONS} value={operator} onChange={(next) => onChange({ ...assertion, operator: next })} />
      <div className="flex min-w-0 flex-1">
        {isUnary(operator) ? null : <CodeField label="Expected" placeholder={isNew ? "200" : ""} value={value} onChange={(next) => onChange({ ...assertion, value: next })} />}
      </div>
      <button
        aria-label="Remove"
        className={`flex size-6 shrink-0 cursor-pointer items-center justify-center text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover/line:opacity-100 ${isNew ? "invisible" : ""}`}
        type="button"
        onClick={onRemove}
      >
        <XIcon className="size-3" />
      </button>
    </div>
  );
}

export function TestsEditor({ draft, onChange }: { draft: RequestDraft; onChange: (change: Partial<RequestDraft>) => void }) {
  const { assertions, scripts } = draft;
  const shown = [...assertions, NEW];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="max-h-[50%] shrink-0 overflow-y-auto">
        {shown.map((assertion, index) => (
          <AssertionRow
            key={index}
            assertion={assertion}
            isNew={index === assertions.length}
            onChange={(next) => onChange({ assertions: index === assertions.length ? [...assertions, next] : assertions.with(index, next) })}
            onRemove={() => onChange({ assertions: assertions.toSpliced(index, 1) })}
          />
        ))}
      </div>
      <PartTitle>Test script</PartTitle>
      <CodeEditor
        label="Test script"
        language="javascript"
        placeholder={'test("has users", () => {\n  expect(response.json.users.length).toBeGreaterThan(0)\n})'}
        value={scripts.tests}
        onChange={(tests) => onChange({ scripts: { ...scripts, tests } })}
      />
    </div>
  );
}
