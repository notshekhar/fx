/** Add or edit one database connection, and try it before saving. */
import { CheckIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { pathForFile } from "../../lib/filePaths";
import { useCurrentMachineId, useMachineName } from "../../loop/currentMachine";
import { type AgentAccess, DATABASE_LABEL, databaseActions, type DatabaseConnection, type DatabaseType } from "../../loop/databases";
import { pickFiles } from "../chat/composerFiles";
import { Field, FormError } from "../automation/fields";
import { MachineFileDialog } from "../machines/MachineFileDialog";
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
import { Switch } from "../ui/switch";
import {
  EMPTY_DATABASE_FORM,
  formFromConnection,
  inputFromForm,
  validateDatabaseForm,
  withFile,
  withType,
  type DatabaseForm,
} from "./databaseForm";

const TYPES = Object.entries(DATABASE_LABEL).map(([value, label]) => ({ value: value as DatabaseType, label }));

const ACCESS: ReadonlyArray<{ value: AgentAccess; label: string }> = [
  { value: "read", label: "Read only" },
  { value: "full", label: "Read and write" },
];
const ACCESS_HINT: Readonly<Record<AgentAccess, string>> = {
  read: "Agents can look things up, but every write is refused.",
  full: "Agents can add, change and delete anything in it, without asking first.",
};

type Change = (patch: Partial<DatabaseForm>) => void;

function AddressFields({ form, onChange }: { form: DatabaseForm; onChange: Change }) {
  return (
    <div className="flex gap-3">
      <div className="min-w-0 flex-1">
        <Field label="Host">
          <Input
            aria-label="Host"
            className="font-mono"
            placeholder="db.example.com"
            value={form.host}
            onChange={(event) => onChange({ host: event.target.value })}
          />
        </Field>
      </div>
      <div className="w-24 shrink-0">
        <Field label="Port">
          <Input
            aria-label="Port"
            className="font-mono"
            inputMode="numeric"
            value={form.port}
            onChange={(event) => onChange({ port: event.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}

function LoginFields({ form, hasPassword, onChange }: { form: DatabaseForm; hasPassword: boolean; onChange: Change }) {
  const machine = useMachineName();
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="User" hint={form.agentAccess === "read" ? "Best is a user that can only read." : undefined}>
        <Input
          aria-label="User"
          className="font-mono"
          value={form.user}
          onChange={(event) => onChange({ user: event.target.value })}
        />
      </Field>
      <Field label="Password" hint={`Kept on ${machine}, never shown again.`}>
        <Input
          aria-label="Password"
          className="font-mono"
          placeholder={hasPassword ? "•••••• unchanged" : ""}
          type="password"
          value={form.password}
          onChange={(event) => onChange({ password: event.target.value })}
        />
      </Field>
    </div>
  );
}

function SwitchSetting({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <div className="text-[13px] font-medium text-foreground">{label}</div>
        <p className="text-xs leading-[1.45] text-muted-foreground/80">{hint}</p>
      </div>
      <Switch aria-label={label} checked={checked} disabled={disabled} onCheckedChange={(next) => onChange(Boolean(next))} />
    </div>
  );
}

function FileFields({ form, adding, onForm }: { form: DatabaseForm; adding: boolean; onForm: (form: DatabaseForm) => void }) {
  const machine = useMachineName();
  const [browsing, setBrowsing] = useState(false);
  const isHere = useCurrentMachineId() === null;
  const choose = async () => {
    const [file] = await pickFiles();
    const path = file && pathForFile(file);
    if (path) onForm(withFile(form, path));
  };
  return (
    <>
      <Field label="File" hint={isHere ? undefined : `The path on ${machine}.`}>
        <div className="flex gap-2">
          <Input
            aria-label="File"
            className="min-w-0 flex-1 font-mono"
            placeholder="~/Documents/tracker.db"
            value={form.database}
            onChange={(event) => onForm({ ...form, database: event.target.value })}
          />
          <Button variant="outline" onClick={() => (isHere ? void choose() : setBrowsing(true))}>
            Choose…
          </Button>
        </div>
      </Field>
      <MachineFileDialog
        open={browsing}
        onClose={() => setBrowsing(false)}
        onPick={(path) => {
          setBrowsing(false);
          onForm(withFile(form, path));
        }}
      />
      {adding ? (
        <SwitchSetting
          checked={form.create}
          hint="Starts an empty database there. A file that exists is left as it is."
          label="Create the file if it isn't there"
          onChange={(create) => onForm({ ...form, create })}
        />
      ) : null}
    </>
  );
}

function ServerFields({ form, hasPassword, onChange }: { form: DatabaseForm; hasPassword: boolean; onChange: Change }) {
  const always = form.type === "redshift";
  return (
    <>
      <AddressFields form={form} onChange={onChange} />
      <Field label="Database">
        <Input
          aria-label="Database"
          className="font-mono"
          value={form.database}
          onChange={(event) => onChange({ database: event.target.value })}
        />
      </Field>
      <LoginFields form={form} hasPassword={hasPassword} onChange={onChange} />
      <SwitchSetting
        checked={always || form.ssl}
        disabled={always}
        hint={always ? "Redshift is always encrypted." : "Most hosted databases need it."}
        label="Encrypt with SSL"
        onChange={(ssl) => onChange({ ssl })}
      />
    </>
  );
}

/** The dialog's form, and what its two buttons do with it. */
function useDatabaseForm(open: boolean, connection: DatabaseConnection | null, onDone: () => void) {
  const [form, setForm] = useState<DatabaseForm>(EMPTY_DATABASE_FORM);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"test" | "save" | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(connection ? formFromConnection(connection) : EMPTY_DATABASE_FORM);
    setError(null);
    setConnected(false);
  }, [open, connection]);

  const change = (next: DatabaseForm) => {
    setForm(next);
    setConnected(false);
  };

  const run = async (action: "test" | "save", work: () => Promise<unknown>, done: () => void) => {
    const problem = validateDatabaseForm(form);
    setError(problem);
    if (problem) return;
    setBusy(action);
    try {
      await work();
      done();
    } catch (cause) {
      setConnected(false);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  const input = () => inputFromForm(form);
  const test = () => run("test", () => databaseActions.test(input(), connection?.id), () => setConnected(true));
  const save = () =>
    run("save", () => (connection ? databaseActions.update(connection.id, input()) : databaseActions.add(input())), onDone);

  return { form, change, error, busy, connected, test, save };
}

/** Opens with `connection` to edit it, or with null to add one. */
export function DatabaseDialog({
  open,
  connection,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  connection: DatabaseConnection | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const { form, change, error, busy, connected, test, save } = useDatabaseForm(open, connection, () => {
    onSaved();
    onOpenChange(false);
  });
  const patch: Change = (fields) => change({ ...form, ...fields });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{connection ? `Edit ${connection.title}` : "Add a database"}</DialogTitle>
          <DialogDescription>For your agents, and for you in the Database panel, where you can always edit it.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-4">
          <Field label="Title" hint="What you call it. Agents see this name.">
            <Input
              aria-label="Title"
              autoFocus={!connection}
              placeholder="Shop production"
              value={form.title}
              onChange={(event) => patch({ title: event.target.value })}
            />
          </Field>
          <Field label="Type">
            <Segmented options={TYPES} value={form.type} onChange={(type) => change(withType(form, type))} />
          </Field>
          {form.type === "sqlite" ? (
            <FileFields adding={!connection} form={form} onForm={change} />
          ) : (
            <ServerFields form={form} hasPassword={connection?.hasPassword ?? false} onChange={patch} />
          )}
          <Field label="Agents can" hint={ACCESS_HINT[form.agentAccess]}>
            <Segmented options={ACCESS} value={form.agentAccess} onChange={(agentAccess) => patch({ agentAccess })} />
          </Field>
          <FormError error={error} />
        </DialogPanel>
        <DialogFooter>
          <Button className="me-auto" disabled={busy !== null} variant="outline" onClick={() => void test()}>
            {busy === "test" ? <Spinner className="size-3.5" /> : null}
            {connected ? <CheckIcon className="size-3.5 text-success" /> : null}
            {connected ? "Connected" : "Test connection"}
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy !== null} onClick={() => void save()}>
            {busy === "save" ? <Spinner className="size-3.5" /> : null}
            {connection ? "Save" : "Add database"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
