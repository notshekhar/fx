/**
 * Add or edit one MCP server: name, how oren reaches it (a command it starts,
 * or a URL), and its environment variables or headers.
 */
import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { mcpActions, type McpServer, type McpTransport } from "../../loop/mcp";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Segmented } from "../ui/segmented";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import {
  EMPTY_MCP_FORM,
  formFromServer,
  inputFromForm,
  keepsSavedValue,
  newPair,
  validateMcpForm,
  type McpFormPair,
  type McpServerForm,
} from "./mcpServerForm";

const TRANSPORTS: ReadonlyArray<{ value: McpTransport; label: string }> = [
  { value: "stdio", label: "Command (stdio)" },
  { value: "http", label: "HTTP" },
  { value: "sse", label: "SSE" },
];

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-[13px] font-medium text-foreground">{label}</div>
      {children}
      {hint ? <p className="text-xs leading-[1.45] text-muted-foreground/80">{hint}</p> : null}
    </div>
  );
}

/** Name/value rows: a server's environment variables, or its headers. */
function PairRows({
  label,
  hint,
  addLabel,
  namePlaceholder,
  pairs,
  onChange,
}: {
  label: string;
  hint: string;
  addLabel: string;
  namePlaceholder: string;
  pairs: readonly McpFormPair[];
  onChange: (pairs: readonly McpFormPair[]) => void;
}) {
  const change = (key: string, patch: Partial<McpFormPair>) =>
    onChange(pairs.map((pair) => (pair.key === key ? { ...pair, ...patch } : pair)));
  return (
    <Field label={label} hint={hint}>
      {pairs.length > 0 ? (
        <div className="space-y-1.5">
          {pairs.map((pair) => (
            <div className="flex items-center gap-1.5" key={pair.key}>
              <Input
                aria-label={`${label}: name`}
                className="w-2/5 shrink-0 font-mono"
                placeholder={namePlaceholder}
                size="sm"
                value={pair.name}
                onChange={(event) => change(pair.key, { name: event.target.value })}
              />
              <Input
                aria-label={`${label}: value`}
                className="min-w-0 flex-1 font-mono"
                placeholder={keepsSavedValue(pair) ? "•••••• unchanged" : "value"}
                size="sm"
                type="password"
                value={pair.value}
                onChange={(event) => change(pair.key, { value: event.target.value })}
              />
              <Button
                aria-label={`Remove ${pair.name || "this row"}`}
                size="icon-xs"
                variant="ghost"
                onClick={() => onChange(pairs.filter((other) => other.key !== pair.key))}
              >
                <XIcon className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      ) : null}
      <Button size="xs" variant="ghost" className="-ms-2" onClick={() => onChange([...pairs, newPair()])}>
        <PlusIcon className="size-3.5" />
        {addLabel}
      </Button>
    </Field>
  );
}

function StdioFields({ form, onChange }: { form: McpServerForm; onChange: (patch: Partial<McpServerForm>) => void }) {
  return (
    <>
      <Field label="Command">
        <Input
          aria-label="Command"
          className="font-mono"
          placeholder="npx"
          value={form.command}
          onChange={(event) => onChange({ command: event.target.value })}
        />
      </Field>
      <Field
        label="Arguments"
        hint="Separated by spaces or new lines. Put quotes around one that has spaces in it."
      >
        <Textarea
          aria-label="Arguments"
          className="font-mono"
          placeholder="-y @modelcontextprotocol/server-filesystem ~/Documents"
          rows={2}
          size="sm"
          value={form.args}
          onChange={(event) => onChange({ args: event.target.value })}
        />
      </Field>
      <PairRows
        addLabel="Add a variable"
        hint="Passed to the command. Values are kept where the server runs and never shown again."
        label="Environment variables"
        namePlaceholder="API_KEY"
        pairs={form.env}
        onChange={(env) => onChange({ env })}
      />
    </>
  );
}

function RemoteFields({ form, onChange }: { form: McpServerForm; onChange: (patch: Partial<McpServerForm>) => void }) {
  return (
    <>
      <Field label="URL" hint="Codex only runs servers it starts itself (stdio); other agents use this one.">
        <Input
          aria-label="URL"
          className="font-mono"
          placeholder="https://example.com/mcp"
          value={form.url}
          onChange={(event) => onChange({ url: event.target.value })}
        />
      </Field>
      <PairRows
        addLabel="Add a header"
        hint="Sent with every request, e.g. Authorization. Values are never shown again."
        label="Headers"
        namePlaceholder="Authorization"
        pairs={form.headers}
        onChange={(headers) => onChange({ headers })}
      />
    </>
  );
}

/** Opens with `server` to edit it, or with null to add one. */
export function McpServerDialog({
  open,
  server,
  takenNames,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  server: McpServer | null;
  takenNames: readonly string[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<McpServerForm>(EMPTY_MCP_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(server ? formFromServer(server) : EMPTY_MCP_FORM);
    setError(null);
  }, [open, server]);

  const change = (patch: Partial<McpServerForm>) => setForm((current) => ({ ...current, ...patch }));

  const save = async () => {
    const problem = validateMcpForm(form, takenNames);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const input = inputFromForm(form);
      if (server) await mcpActions.update(server.id, { ...input, enabled: server.enabled });
      else await mcpActions.add(input);
      onSaved();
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
          <DialogTitle>{server ? `Edit ${server.name}` : "Add an MCP server"}</DialogTitle>
          <DialogDescription>Agents get its tools the next time they open a session.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-4">
          <Field label="Name" hint="Letters, digits, - and _.">
            <Input
              aria-label="Name"
              autoFocus={!server}
              className="font-mono"
              placeholder="filesystem"
              value={form.name}
              onChange={(event) => change({ name: event.target.value })}
            />
          </Field>
          <Field label="Runs as">
            <Segmented options={TRANSPORTS} value={form.transport} onChange={(transport) => change({ transport })} />
          </Field>
          {form.transport === "stdio" ? (
            <StdioFields form={form} onChange={change} />
          ) : (
            <RemoteFields form={form} onChange={change} />
          )}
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
            {server ? "Save" : "Add server"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
