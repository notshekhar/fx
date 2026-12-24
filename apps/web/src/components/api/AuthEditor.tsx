/** How a request, folder or collection proves who it is. */
import type { Auth } from "@oren/api-client";

import { Field } from "../automation/fields";
import { Segmented } from "../ui/segmented";
import { Input } from "../ui/input";
import { CodeField } from "./editor/CodeField";

const MODES = [
  { value: "none", label: "None" },
  { value: "inherit", label: "Inherit" },
  { value: "bearer", label: "Bearer token" },
  { value: "basic", label: "Basic" },
];

function BoxedField({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (value: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex h-8 items-center rounded-lg border border-input bg-background px-2.5 focus-within:border-ring dark:bg-input/32">
        <CodeField label={label} placeholder={placeholder} value={value} onChange={onChange} />
      </div>
    </Field>
  );
}

function explain(mode: string, canInherit: boolean): string | null {
  if (mode === "none") return "No Authorization header is added.";
  if (mode === "inherit") return canInherit ? "Uses the nearest folder's auth, or the collection's." : "There is nothing above a collection to inherit from.";
  if (mode === "bearer" || mode === "basic") return null;
  return `oren can't edit “${mode}” auth. It stays in the file as it is, and nothing is sent for it.`;
}

/** `canInherit`: false for a collection. */
export function AuthEditor({ auth, canInherit = true, onChange }: { auth: Auth; canInherit?: boolean; onChange: (auth: Auth) => void }) {
  const change = (fields: Partial<Auth>) => onChange({ ...auth, ...fields });
  const note = explain(auth.mode, canInherit);
  return (
    <div className="max-w-md space-y-4 p-3">
      <Segmented options={canInherit ? MODES : MODES.filter(({ value }) => value !== "inherit")} value={auth.mode} onChange={(mode) => change({ mode })} />
      {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
      {auth.mode === "bearer" ? <BoxedField label="Token" placeholder="{{token}}" value={auth.token} onChange={(token) => change({ token })} /> : null}
      {auth.mode === "basic" ? (
        <>
          <BoxedField label="Username" placeholder="{{username}}" value={auth.username} onChange={(username) => change({ username })} />
          <Field label="Password">
            <Input aria-label="Password" className="font-mono" type="password" value={auth.password} onChange={(event) => change({ password: event.target.value })} />
          </Field>
        </>
      ) : null}
    </div>
  );
}
