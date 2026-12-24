/**
 * Settings → Databases: the connections every agent can query with oren's
 * `sql` tool, and which of them it may write to. One an agent saved (`create_connection`) shows here too.
 */
import { DatabaseIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { currentMachineId } from "../../loop/currentMachine";
import { onMachine } from "../../loop/machines";
import { DATABASE_LABEL, databaseActions, useDatabases, type DatabaseConnection } from "../../loop/databases";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { DatabaseDialog } from "./DatabaseDialog";
import { reportSettingsError } from "./settingsErrors";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

function addressOf({ type, user, host, port, database }: DatabaseConnection): string {
  if (type === "sqlite") return database;
  return `${user}@${host}:${port}/${database}`;
}

function ConnectionCard({
  connection,
  onEdit,
  onRemove,
}: {
  connection: DatabaseConnection;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const address = addressOf(connection);
  return (
    <div className="flex items-start gap-3 rounded-xl px-3 py-3 sm:px-4">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/30 text-foreground/80">
        <DatabaseIcon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex min-h-5 items-center gap-2">
          <h3 className="truncate text-sm font-medium text-foreground">{connection.title}</h3>
          <span className="text-xs text-muted-foreground/80">{DATABASE_LABEL[connection.type]}</span>
          <span className="rounded-md border border-border/60 px-1.5 py-px text-[11px] text-muted-foreground">
            {connection.agentAccess === "full" ? "Agents read and write" : "Agents read only"}
          </span>
        </div>
        <p className="truncate font-mono text-[12px] text-muted-foreground" title={address}>
          {address}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button aria-label={`Edit ${connection.title}`} size="icon-xs" variant="ghost" onClick={onEdit}>
          <PencilIcon className="size-3.5" />
        </Button>
        <Button aria-label={`Remove ${connection.title}`} size="icon-xs" variant="ghost" onClick={onRemove}>
          <Trash2Icon className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}

/** `connection` outlives `open` so the title doesn't blank while the dialog closes. */
function RemoveConnectionDialog({
  open,
  connection,
  onOpenChange,
  onRemoved,
}: {
  open: boolean;
  connection: DatabaseConnection | null;
  onOpenChange: (open: boolean) => void;
  onRemoved: () => void;
}) {
  const [removing, setRemoving] = useState(false);
  const remove = async () => {
    if (!connection) return;
    setRemoving(true);
    try {
      await databaseActions.remove(connection.id);
      onRemoved();
      onOpenChange(false);
    } catch (cause) {
      reportSettingsError(`Couldn't remove ${connection.title}`, cause);
    } finally {
      setRemoving(false);
    }
  };
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {connection?.title}{onMachine(currentMachineId())}?</AlertDialogTitle>
          <AlertDialogDescription>
            Agents can't query it anymore{connection?.hasPassword ? ", and its saved password is deleted" : ""}. The database itself stays as it is.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
          <Button disabled={removing} variant="destructive" onClick={() => void remove()}>
            {removing ? <Spinner className="size-3.5" /> : null}
            Remove
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}

function ConnectionList({
  connections,
  error,
  onEdit,
  onRemove,
}: {
  connections: readonly DatabaseConnection[] | null;
  error: string | null;
  onEdit: (connection: DatabaseConnection) => void;
  onRemove: (connection: DatabaseConnection) => void;
}) {
  if (error) {
    return <p className="px-3 py-2 text-[13px] text-destructive sm:px-4">Couldn't read the databases: {error}</p>;
  }
  if (connections === null) {
    return (
      <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground sm:px-4">
        <Spinner className="size-3.5" /> Loading databases…
      </div>
    );
  }
  if (connections.length === 0) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground sm:px-4">
        No databases yet. Add one and ask any agent about what's in it.
      </p>
    );
  }
  return connections.map((connection) => (
    <ConnectionCard
      key={connection.id}
      connection={connection}
      onEdit={() => onEdit(connection)}
      onRemove={() => onRemove(connection)}
    />
  ));
}

export function DatabasesSettingsPanel() {
  const { connections, error, reload } = useDatabases();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<DatabaseConnection | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<DatabaseConnection | null>(null);

  const openDialog = (connection: DatabaseConnection | null) => {
    setEditing(connection);
    setDialogOpen(true);
  };
  const confirmRemove = (connection: DatabaseConnection) => {
    setRemoveTarget(connection);
    setRemoveOpen(true);
  };

  return (
    <SettingsPageContainer>
      <SettingsSection
        {...searchableSetting("databases")}
        headerAction={
          <Button size="xs" variant="ghost" onClick={() => openDialog(null)}>
            <PlusIcon className="size-3.5" />
            Add database
          </Button>
        }
      >
        <p className="max-w-xl px-3 pb-1 text-[13px] leading-[1.45] text-muted-foreground/80 sm:px-4">
          Every agent can run SQL on these. You choose for each one whether it may also write.
        </p>
        <ConnectionList connections={connections} error={error} onEdit={openDialog} onRemove={confirmRemove} />
      </SettingsSection>
      <DatabaseDialog
        connection={editing}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSaved={() => void reload()}
      />
      <RemoveConnectionDialog
        connection={removeTarget}
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        onRemoved={() => void reload()}
      />
    </SettingsPageContainer>
  );
}
