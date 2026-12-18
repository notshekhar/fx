/**
 * Settings → MCP servers: the servers fx hands every agent it starts, on top
 * of its own. Each shows how fx reaches it (the command, or the URL), the
 * names of its environment variables or headers (never their values), a
 * switch, and edit/remove.
 *
 * fx doesn't connect to these itself — the agent does, when it opens a
 * session — so there is no live status here, and a change shows up in the
 * next session, not the running ones.
 */
import { GlobeIcon, PencilIcon, PlusIcon, TerminalIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { mcpActions, useMcpServers, type McpServer } from "../../loop/mcp";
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
import { Switch } from "../ui/switch";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { BuiltinMcpServerCard } from "./BuiltinMcpServerCard";
import { McpServerDialog } from "./McpServerDialog";
import { formatArgs } from "./mcpServerForm";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";

function reportError(title: string, cause: unknown) {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: cause instanceof Error ? cause.message : String(cause),
    }),
  );
}

const TRANSPORT_LABEL: Record<McpServer["transport"], string> = {
  stdio: "command",
  http: "HTTP",
  sse: "SSE",
};

function serverTarget(server: McpServer): string {
  if (server.transport !== "stdio") return server.url;
  return [server.command, formatArgs(server.args)].filter(Boolean).join(" ");
}

function secretNames(server: McpServer): readonly string[] {
  return (server.transport === "stdio" ? server.env : server.headers).map((pair) => pair.name);
}

function ServerMark({ server }: { server: McpServer }) {
  const Icon = server.transport === "stdio" ? TerminalIcon : GlobeIcon;
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/30 text-foreground/80">
      <Icon className="size-4" />
    </span>
  );
}

function SecretChips({ names }: { names: readonly string[] }) {
  if (names.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1 pt-1">
      {names.map((name) => (
        <span
          className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
          key={name}
        >
          {name}
          <span className="tracking-widest text-muted-foreground/50">••••</span>
        </span>
      ))}
    </div>
  );
}

function ServerCard({
  server,
  onEdit,
  onRemove,
  onChanged,
}: {
  server: McpServer;
  onEdit: () => void;
  onRemove: () => void;
  onChanged: () => void;
}) {
  const [switching, setSwitching] = useState(false);
  const setEnabled = async (enabled: boolean) => {
    setSwitching(true);
    try {
      await mcpActions.setEnabled(server.id, enabled);
      onChanged();
    } catch (cause) {
      reportError(`Couldn't change ${server.name}`, cause);
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="flex items-start gap-3 rounded-xl px-3 py-3 sm:px-4" data-mcp-server={server.name}>
      <ServerMark server={server} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex min-h-5 items-center gap-2">
          <h3 className="truncate font-mono text-sm font-medium text-foreground">{server.name}</h3>
          <span className="text-xs text-muted-foreground/70">{TRANSPORT_LABEL[server.transport]}</span>
          {server.transport !== "stdio" ? (
            <span className="text-xs text-muted-foreground/50">· not for Codex</span>
          ) : null}
        </div>
        <p className="truncate font-mono text-[12px] text-muted-foreground" title={serverTarget(server)}>
          {serverTarget(server)}
        </p>
        <SecretChips names={secretNames(server)} />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button aria-label={`Edit ${server.name}`} size="icon-xs" variant="ghost" onClick={onEdit}>
          <PencilIcon className="size-3.5" />
        </Button>
        <Button aria-label={`Remove ${server.name}`} size="icon-xs" variant="ghost" onClick={onRemove}>
          <Trash2Icon className="size-3.5" />
        </Button>
        <Switch
          aria-label={`Use ${server.name}`}
          className="ms-1.5"
          checked={server.enabled}
          disabled={switching}
          onCheckedChange={(checked) => void setEnabled(Boolean(checked))}
        />
      </div>
    </div>
  );
}

/** `server` outlives `open` so the title doesn't blank while the dialog closes. */
function RemoveServerDialog({
  open,
  server,
  onOpenChange,
  onRemoved,
}: {
  open: boolean;
  server: McpServer | null;
  onOpenChange: (open: boolean) => void;
  onRemoved: () => void;
}) {
  const [removing, setRemoving] = useState(false);
  const remove = async () => {
    if (!server) return;
    setRemoving(true);
    try {
      await mcpActions.remove(server.id);
      onRemoved();
      onOpenChange(false);
    } catch (cause) {
      reportError(`Couldn't remove ${server.name}`, cause);
    } finally {
      setRemoving(false);
    }
  };
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {server?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Agents stop getting its tools in new sessions, and its saved variables and headers are
            deleted.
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

function ServerList({
  servers,
  error,
  onEdit,
  onRemove,
  onChanged,
}: {
  servers: readonly McpServer[] | null;
  error: string | null;
  onEdit: (server: McpServer) => void;
  onRemove: (server: McpServer) => void;
  onChanged: () => void;
}) {
  if (error) {
    return <p className="px-3 py-2 text-[13px] text-destructive sm:px-4">Couldn't read the servers: {error}</p>;
  }
  if (servers === null) {
    return (
      <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground sm:px-4">
        <Spinner className="size-3.5" /> Loading servers…
      </div>
    );
  }
  if (servers.length === 0) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground sm:px-4">
        No servers of your own yet. Add one to give every agent its tools: a filesystem, a database,
        your issue tracker.
      </p>
    );
  }
  return servers.map((server) => (
    <ServerCard
      key={server.id}
      server={server}
      onChanged={onChanged}
      onEdit={() => onEdit(server)}
      onRemove={() => onRemove(server)}
    />
  ));
}

export function McpSettingsPanel() {
  const { servers, error, reload } = useMcpServers();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<McpServer | null>(null);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<McpServer | null>(null);
  const takenNames = (servers ?? []).filter((server) => server.id !== editing?.id).map((server) => server.name);

  const openDialog = (server: McpServer | null) => {
    setEditing(server);
    setDialogOpen(true);
  };
  const confirmRemove = (server: McpServer) => {
    setRemoveTarget(server);
    setRemoveOpen(true);
  };

  return (
    <SettingsPageContainer>
      <SettingsSection
        id="mcp-servers"
        title="MCP servers"
        headerAction={
          <Button size="xs" variant="ghost" onClick={() => openDialog(null)}>
            <PlusIcon className="size-3.5" />
            Add server
          </Button>
        }
      >
        <p className="max-w-xl px-3 pb-1 text-[13px] leading-[1.45] text-muted-foreground/80 sm:px-4">
          Changes apply to the next session an agent opens. Codex only runs stdio servers (ones fx
          starts with a command).
        </p>
        <BuiltinMcpServerCard />
        <ServerList
          error={error}
          servers={servers}
          onChanged={() => void reload()}
          onEdit={openDialog}
          onRemove={confirmRemove}
        />
      </SettingsSection>
      <McpServerDialog
        open={dialogOpen}
        server={editing}
        takenNames={takenNames}
        onOpenChange={setDialogOpen}
        onSaved={() => void reload()}
      />
      <RemoveServerDialog
        open={removeOpen}
        server={removeTarget}
        onOpenChange={setRemoveOpen}
        onRemoved={() => void reload()}
      />
    </SettingsPageContainer>
  );
}
