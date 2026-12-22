/**
 * Connected machines: the user's other machines across the top, the picked
 * one's threads below. Importing a thread makes a fresh copy of it that runs
 * on that machine and shows in this machine's sidebar; the original goes on
 * untouched.
 */
import { EnvironmentId, type ThreadId } from "@loop/contracts";
import { scopeThreadRef } from "@loop/runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { SearchIcon, ServerIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import { threadTitle } from "../../loop/handlers/shell";
import { importMachineThread, listMachineThreads, useMachines, type Machine, type MachineThread } from "../../loop/machines";
import { useThreadShells } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { waitForThreadInShell } from "../ChatView.logic";
import { tildePath } from "../settings/folderLabel";
import { reportSettingsError } from "../settings/settingsErrors";
import { SettingsPageContainer } from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { threadGroups } from "./connectedThreads.logic";
import { ImportRunningDialog } from "./ImportRunningDialog";
import { MachineDot } from "./MachineDot";

function MachineTabs({ machines, selected, onSelect }: { machines: readonly Machine[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5 px-3 pb-3 sm:px-4" role="tablist" aria-label="Machine">
      {machines.map((machine) => {
        const active = machine.id === selected;
        const online = machine.state === "online";
        return (
          <button
            key={machine.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(machine.id)}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-[12.5px] transition-colors",
              active
                ? "border-border bg-accent text-foreground"
                : "border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              !online && "opacity-60",
            )}
          >
            <ServerIcon className="size-4" />
            {machine.name}
            <MachineDot online={online} />
          </button>
        );
      })}
    </div>
  );
}

function ThreadLine({ thread, importing, onImport }: { thread: MachineThread; importing: boolean; onImport: (thread: MachineThread) => void }) {
  return (
    <div className="flex items-center gap-4 rounded-lg px-3 py-2 sm:px-4">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-foreground" title={threadTitle(thread)}>
          {threadTitle(thread)}
        </div>
        <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground/80">
          {thread.running ? (
            <>
              <span aria-hidden className="size-1.5 animate-status-pulse rounded-full bg-info" />
              Running now
            </>
          ) : (
            formatRelativeTimeLabel(new Date(thread.mtime).toISOString())
          )}
        </div>
      </div>
      <Button size="xs" variant="outline" disabled={importing} onClick={() => onImport(thread)}>
        {importing ? <Spinner className="size-3" /> : null}
        Import
      </Button>
    </div>
  );
}

function useMachineThreads(machineId: string) {
  const [threads, setThreads] = useState<readonly MachineThread[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    listMachineThreads(machineId).then(
      (found) => current && setThreads(found),
      (cause: unknown) => current && setError(cause instanceof Error ? cause.message : String(cause)),
    );
    return () => {
      current = false;
    };
  }, [machineId]);
  return { threads, error };
}

/** Imports a thread and opens the copy. */
function useImport(machine: Machine) {
  const navigate = useNavigate();
  const [importing, setImporting] = useState<string | null>(null);
  const importThread = useCallback(
    async (thread: MachineThread, options: { readonly worktree: boolean }) => {
      setImporting(thread.id);
      try {
        const { sessionId } = await importMachineThread(machine.id, thread.id, options);
        const ref = scopeThreadRef(EnvironmentId.make(machine.id), sessionId as ThreadId);
        await waitForThreadInShell(ref);
        void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
      } catch (cause) {
        reportSettingsError("Couldn't import it", cause);
      } finally {
        setImporting(null);
      }
    },
    [machine.id, navigate],
  );
  return { importing, importThread };
}

function MachineThreads({ machine }: { machine: Machine }) {
  const { threads, error } = useMachineThreads(machine.id);
  const { importing, importThread } = useImport(machine);
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState<MachineThread | null>(null);
  // Ones already in this sidebar need no import.
  const shells = useThreadShells();
  const here = useMemo(
    () => new Set<string>(shells.filter((shell) => shell.environmentId === machine.id).map((shell) => shell.id)),
    [machine.id, shells],
  );
  const groups = useMemo(() => threadGroups((threads ?? []).filter(({ id }) => !here.has(id)), query), [here, query, threads]);

  if (error) return <Note tone="error">Couldn't ask {machine.name}: {error}</Note>;
  if (threads === null) {
    return (
      <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground sm:px-4">
        <Spinner className="size-3.5" /> Asking {machine.name} for its threads…
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="relative max-w-xs px-3 sm:px-4">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-5.5 size-3.5 -translate-y-1/2 text-muted-foreground/80 sm:left-6.5" />
        <Input
          aria-label="Filter threads"
          className="ps-7"
          placeholder="Filter by title or folder"
          size="sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {groups.length === 0 ? <Note>{query ? "No match." : `Nothing on ${machine.name} that isn't here already.`}</Note> : null}
      {groups.map(({ cwd, threads: own }) => (
        <div key={cwd} className="space-y-1">
          <div className="flex items-baseline gap-2 px-3 sm:px-4">
            <h3 className="truncate font-mono text-[12.5px] font-medium text-foreground" title={cwd}>
              {tildePath(cwd)}
            </h3>
            <span className="text-[12px] text-muted-foreground/80">{own.length}</span>
          </div>
          <div className="divide-y divide-border/50">
            {own.map((thread) => (
              <ThreadLine
                key={thread.id}
                thread={thread}
                importing={importing === thread.id}
                onImport={(picked) => (picked.running ? setAsking(picked) : void importThread(picked, { worktree: false }))}
              />
            ))}
          </div>
        </div>
      ))}
      <ImportRunningDialog
        thread={asking}
        onClose={() => setAsking(null)}
        onImport={(thread, options) => {
          setAsking(null);
          void importThread(thread, options);
        }}
      />
    </div>
  );
}

function Note({ tone = "quiet", children }: { tone?: "quiet" | "error"; children: React.ReactNode }) {
  return (
    <p className={cn("px-3 py-2 text-[13px] sm:px-4", tone === "error" ? "text-destructive" : "text-muted-foreground")}>{children}</p>
  );
}

function NoMachines() {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-24 text-center">
      <ServerIcon className="size-7 text-muted-foreground/80" />
      <div className="space-y-1">
        <h2 className="text-base font-medium text-foreground">No machines yet</h2>
        <p className="max-w-sm text-[13px] text-muted-foreground">
          Add another machine that runs oren, and you can start threads on it from here and pick up the ones it already has.
        </p>
      </div>
      <Button size="sm" onClick={() => void navigate({ to: "/settings/machines" })}>
        Add a machine
      </Button>
    </div>
  );
}

function unavailableText({ name, state }: Machine): string {
  switch (state) {
    case "connecting":
      return `Connecting to ${name}…`;
    case "refused":
      return `${name} no longer lets this machine in. Pair with it again in Settings.`;
    case "outdated":
      return `${name} runs another version of oren. Update oren on both machines.`;
    default:
      return `${name} is offline. Its threads show here when it's back.`;
  }
}

export function ConnectedMachinesPage() {
  const machines = useMachines();
  const [picked, setPicked] = useState<string | null>(null);
  const selected = machines.find(({ id }) => id === picked) ?? machines.find(({ state }) => state === "online") ?? machines[0];

  return (
    <SettingsPageContainer>
      {selected ? (
        <section>
          <p className="max-w-xl px-3 pb-3 text-[13px] leading-[1.45] text-muted-foreground/80 sm:px-4">
            Import a thread to carry it on from here. It's a copy that runs on its own machine; the original stays as it is.
          </p>
          <MachineTabs machines={machines} selected={selected.id} onSelect={setPicked} />
          {selected.state === "online" ? (
            <MachineThreads key={selected.id} machine={selected} />
          ) : (
            <Note>{unavailableText(selected)}</Note>
          )}
        </section>
      ) : (
        <NoMachines />
      )}
    </SettingsPageContainer>
  );
}
