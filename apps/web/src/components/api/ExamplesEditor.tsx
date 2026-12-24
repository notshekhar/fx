/** The answers a request's mock gives: each with a status, a body and when to use it. */
import { type Example, type MockRule, row, type RuleSource } from "@oren/api-client";
import { PlusIcon, StarIcon, Trash2Icon, XIcon } from "lucide-react";
import { useState } from "react";

import { statusTone } from "~/api/format";
import { cn } from "~/lib/utils";

import { PickSelect } from "../automation/fields";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import { Centered } from "../workbench/Centered";
import { IconButton } from "../workbench/IconButton";
import { CodeEditor } from "./editor/CodeEditor";
import type { EditorLanguage } from "./editor/languages";
import { VariablesContext } from "./editor/VariablesContext";
import { NumberInput } from "./NumberInput";
import { PartTitle, RowTable } from "./RowTable";
import { SectionTabs } from "./SectionTabs";

const BODY_TYPES = [
  { value: "json", label: "JSON" },
  { value: "text", label: "Text" },
  { value: "xml", label: "XML" },
  { value: "html", label: "HTML" },
  { value: "sse", label: "Event stream" },
];

const LANGUAGES: Readonly<Record<string, EditorLanguage>> = { json: "json", xml: "xml", html: "xml" };

const SOURCES: ReadonlyArray<{ value: RuleSource; label: string }> = [
  { value: "query", label: "Query" },
  { value: "header", label: "Header" },
  { value: "param", label: "Path" },
  { value: "body", label: "Body" },
];

const COMPACT = "h-6 min-h-0 min-w-0 shrink-0 text-xs sm:min-h-6";

export function newExample(name: string): Example {
  return { name, status: 200, headers: [], bodyType: "json", body: "", delayMs: 0, isDefault: false, rules: [], intervalMs: 1000, loop: false };
}

function RuleRow({ rule, onChange, onRemove }: { rule: MockRule; onChange: (rule: MockRule) => void; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <PickSelect className={`${COMPACT} w-20`} label="Where to look" options={SOURCES} value={rule.source} onChange={(source) => onChange({ ...rule, source })} />
      <Input aria-label="Name" className="font-mono" placeholder={rule.source === "body" ? "user.id" : "name"} size="sm" value={rule.name} onChange={(event) => onChange({ ...rule, name: event.target.value })} />
      <Input aria-label="Is" className="font-mono" placeholder="value, * or /regex/" size="sm" value={rule.value} onChange={(event) => onChange({ ...rule, value: event.target.value })} />
      <IconButton label="Remove" onClick={onRemove}>
        <XIcon />
      </IconButton>
    </div>
  );
}

function ExampleRules({ rules, onChange }: { rules: readonly MockRule[]; onChange: (rules: readonly MockRule[]) => void }) {
  return (
    <div className="space-y-2 p-3">
      <p className="text-muted-foreground text-xs">Used when every one of these fits the call. Write * for “is there” and ! for “isn't there”.</p>
      {rules.map((rule, index) => (
        <RuleRow key={index} rule={rule} onChange={(next) => onChange(rules.with(index, next))} onRemove={() => onChange(rules.toSpliced(index, 1))} />
      ))}
      <Button size="xs" variant="outline" onClick={() => onChange([...rules, { source: "query", name: "", value: "*", enabled: true }])}>
        <PlusIcon />
        Add a condition
      </Button>
    </div>
  );
}

function ExampleSettings({ example, onChange }: { example: Example; onChange: (change: Partial<Example>) => void }) {
  const { status, bodyType, delayMs, intervalMs, loop } = example;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pt-2 pb-1 text-muted-foreground text-xs">
      <Input aria-label="Name" className="w-36" size="sm" value={example.name} onChange={(event) => onChange({ name: event.target.value })} />
      <NumberInput label="Status" max={599} min={100} value={status} onChange={(next) => onChange({ status: next })} />
      <PickSelect className={`${COMPACT} w-28`} label="Kind of body" options={BODY_TYPES} value={bodyType} onChange={(next) => onChange({ bodyType: next })} />
      <NumberInput label="Delay" max={60_000} min={0} unit="ms" value={delayMs} onChange={(next) => onChange({ delayMs: next })} />
      {bodyType === "sse" ? (
        <>
          <NumberInput label="Between events" max={60_000} min={0} unit="ms" value={intervalMs} onChange={(next) => onChange({ intervalMs: next })} />
          <label className="flex cursor-pointer items-center gap-1.5">
            <Switch checked={loop} onCheckedChange={(next) => onChange({ loop: next })} />
            Start over
          </label>
        </>
      ) : null}
    </div>
  );
}

function ExampleEditor({ example, onChange }: { example: Example; onChange: (change: Partial<Example>) => void }) {
  const [section, setSection] = useState<"body" | "headers" | "rules">("body");
  const { headers, rules, bodyType, body } = example;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <ExampleSettings example={example} onChange={onChange} />
      <SectionTabs
        sections={[
          { id: "body", label: "Body" },
          { id: "headers", label: "Headers", count: headers.length },
          { id: "rules", label: "When", count: rules.length },
        ]}
        value={section}
        onChange={setSection}
      />
      {section === "body" ? (
        <CodeEditor key={bodyType} label="Example body" language={LANGUAGES[bodyType] ?? "text"} placeholder={'{ "id": "{{request.params.id}}", "email": "{{$randomEmail}}" }'} value={body} onChange={(next) => onChange({ body: next })} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {section === "headers" ? <RowTable rows={headers} onChange={(next) => onChange({ headers: next })} /> : <ExampleRules rules={rules} onChange={(next) => onChange({ rules: next })} />}
        </div>
      )}
    </div>
  );
}

function nextName(examples: readonly Example[]): string {
  const taken = new Set(examples.map(({ name }) => name));
  let number = examples.length + 1;
  while (taken.has(`Example ${number}`)) number += 1;
  return `Example ${number}`;
}

export function ExamplesEditor({ examples, onChange }: { examples: readonly Example[]; onChange: (examples: readonly Example[]) => void }) {
  const [picked, setPicked] = useState(0);
  const at = Math.min(picked, examples.length - 1);
  const example = examples[at];
  const add = () => {
    onChange([...examples, { ...newExample(nextName(examples)), headers: [row("Content-Type", "application/json")] }]);
    setPicked(examples.length);
  };
  if (!example) {
    return (
      <Centered>
        <p className="max-w-64 leading-relaxed">The collection's mock server answers this request with an example. Save a response as one, or write it.</p>
        <Button size="sm" variant="outline" onClick={add}>
          <PlusIcon className="size-3.5" />
          Add an example
        </Button>
      </Centered>
    );
  }
  return (
    // What an example may hold is known only when a call comes in, so nothing is marked as missing.
    <VariablesContext value={null}>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-36 shrink-0 flex-col overflow-y-auto border-border/60 border-r">
          <PartTitle
            aside={
              <IconButton label="Add an example" onClick={add}>
                <PlusIcon />
              </IconButton>
            }
          >
            Examples
          </PartTitle>
          {examples.map(({ name, status, isDefault }, index) => (
            <button
              key={index}
              className={cn("mx-1 flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-xs hover:bg-accent/60", index === at && "bg-accent")}
              type="button"
              onClick={() => setPicked(index)}
            >
              <span className={cn("font-mono text-[10px] tabular-nums", statusTone(status))}>{status}</span>
              <span className="min-w-0 flex-1 truncate">{name}</span>
              {isDefault ? <StarIcon aria-label="Default" className="size-3 shrink-0 fill-current text-warning" /> : null}
            </button>
          ))}
          <div className="mt-auto flex justify-end gap-0.5 p-1">
            <IconButton
              active={example.isDefault}
              label="Answer with this one by default"
              onClick={() => onChange(examples.map((entry, index) => ({ ...entry, isDefault: index === at && !example.isDefault })))}
            >
              <StarIcon />
            </IconButton>
            <IconButton label="Remove this example" onClick={() => onChange(examples.toSpliced(at, 1))}>
              <Trash2Icon />
            </IconButton>
          </div>
        </div>
        <ExampleEditor key={at} example={example} onChange={(change) => onChange(examples.with(at, { ...example, ...change }))} />
      </div>
    </VariablesContext>
  );
}
