/**
 * Adding or editing an account of an agent: a name, and the account's own
 * variables. For an agent oren can give its own folder (`homeVariable`), the
 * name is all it takes — the account signs in separately by itself. For any
 * other agent its variables are what tell the accounts apart (an API key, a
 * config folder), as in t3code.
 */
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { agentActions, type AgentRow } from "../../loop/agents";
import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";

interface Variable {
  readonly key: number;
  readonly name: string;
  readonly value: string;
}

let nextKey = 0;
const variable = (name = "", value = ""): Variable => ({ key: (nextKey += 1), name, value });

/** The rows as an object; a blank row is dropped, a bad name is the core's to refuse. */
function variablesOf(rows: readonly Variable[]): Record<string, string> {
  return Object.fromEntries(rows.filter((row) => row.name.trim()).map((row) => [row.name.trim(), row.value]));
}

function hintFor(agent: AgentRow, editing: boolean): string {
  const name = agent.name;
  if (agent.homeVariable) {
    return `oren gives the account its own ${agent.homeVariable} folder, so it signs in separately. Your own setup (instructions, skills, settings) is shared with it.`;
  }
  return editing
    ? "Its own variables start with it, after the agent's."
    : `oren doesn't know where ${name} keeps its sign-in, so the account's own variables are what tell it apart — an API key, or the variable that moves ${name}'s config folder.`;
}

export function AgentAccountDialog({
  agent,
  account,
  open,
  onOpenChange,
  onAdded,
}: {
  /** The agent the account belongs to. */
  agent: AgentRow;
  /** The account being edited; absent when adding one. */
  account?: AgentRow | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded?: (row: AgentRow) => void;
}) {
  const editing = account?.account !== undefined;
  const [name, setName] = useState(account?.account?.name ?? "");
  const [rows, setRows] = useState<readonly Variable[]>(() =>
    Object.entries(account?.account?.env ?? {}).map(([key, value]) => variable(key, value)),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (key: number, patch: Partial<Variable>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const save = async () => {
    if (!name.trim()) {
      setError("Give the account a name, like Work or Personal.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing && account) {
        await agentActions.updateAccount(account.id, name.trim(), variablesOf(rows));
      } else {
        onAdded?.(await agentActions.addAccount(agent.id, name.trim(), variablesOf(rows)));
      }
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${account?.name}` : `Add a ${agent.name} account`}</DialogTitle>
          <DialogDescription>{hintFor(agent, editing)}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-[13px] font-medium text-foreground">Name</div>
            <Input
              aria-label="Account name"
              autoFocus
              placeholder="Work"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void save();
              }}
            />
            <p className="text-xs text-muted-foreground/80">Shown in the model picker as {agent.name} · {name.trim() || "Work"}.</p>
          </div>
          <div className="space-y-1.5">
            <div className="text-[13px] font-medium text-foreground">Environment variables</div>
            {rows.map((row) => (
              <div className="flex items-center gap-1.5" key={row.key}>
                <Input
                  aria-label="Variable name"
                  className="w-2/5 shrink-0 font-mono"
                  placeholder="NAME"
                  size="sm"
                  value={row.name}
                  onChange={(event) => change(row.key, { name: event.target.value })}
                />
                <Input
                  aria-label="Variable value"
                  className="min-w-0 flex-1 font-mono"
                  placeholder="value"
                  size="sm"
                  type="password"
                  value={row.value}
                  onChange={(event) => change(row.key, { value: event.target.value })}
                />
                <Button
                  aria-label={`Remove ${row.name || "this variable"}`}
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => setRows((current) => current.filter((other) => other.key !== row.key))}
                >
                  <XIcon className="size-3.5" />
                </Button>
              </div>
            ))}
            <Button size="xs" variant="ghost" className="-ms-2" onClick={() => setRows((current) => [...current, variable()])}>
              <PlusIcon className="size-3.5" />
              Add a variable
            </Button>
          </div>
          {error ? (
            <p className="text-[13px] text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={() => void save()}>
            {saving ? <Spinner className="size-3.5" /> : null}
            {editing ? "Save" : "Add account"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
