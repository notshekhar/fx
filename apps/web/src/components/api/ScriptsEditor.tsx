/** The JavaScript that runs around a request. */
import type { Scripts } from "@oren/api-client";
import { useState } from "react";

import { Segmented } from "../ui/segmented";
import { CodeEditor } from "./editor/CodeEditor";

type Phase = Exclude<keyof Scripts, "tests">;

const PHASES: ReadonlyArray<{ value: Phase; label: string; hint: string }> = [
  { value: "pre", label: "Before the request", hint: "// Runs before it is sent\noren.vars.set(\"now\", Date.now())" },
  { value: "post", label: "After the response", hint: "// Runs when the response is in\noren.vars.set(\"token\", response.json.token)" },
];

export function ScriptsEditor({ scripts, onChange }: { scripts: Scripts; onChange: (scripts: Scripts) => void }) {
  const [phase, setPhase] = useState<Phase>("pre");
  const { hint, label } = PHASES.find(({ value }) => value === phase)!;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 px-3 pt-2 pb-1">
        <Segmented options={PHASES} value={phase} onChange={setPhase} />
      </div>
      <CodeEditor key={phase} label={label} language="javascript" placeholder={hint} value={scripts[phase]} onChange={(text) => onChange({ ...scripts, [phase]: text })} />
    </div>
  );
}
