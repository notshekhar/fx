/**
 * Settings → Agents: every agent oren runs, and adding more.
 *
 * Each agent shows what it is running (version, and whether a newer one is
 * out), whether it is signed in and as whom, and its actions: sign in (with
 * each method the agent offers), sign out, update, switch off, remove, and
 * add another account of it (AgentAccountDialog), listed under it. A
 * sign-in the agent runs itself can ask for a link to be opened or a code to
 * be entered; those prompts show under the agent.
 *
 * Below, the ACP registry — the public list of agents that speak ACP
 * (Gemini, Copilot, OpenCode, goose, Cursor, …) — with one-click install.
 * Then the agents' own switches (compaction).
 */
import { ChevronDownIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { onMachine } from "../../loop/machines";
import { cn } from "~/lib/utils";
import { useAgentSettings } from "../../loop/agentAccount";
import {
  agentActions,
  agentPromptSession,
  canUpdate,
  outdatedAgents,
  type AgentRow,
  type RegistryAgentRow,
  useAgentRegistry,
  useAgents,
} from "../../loop/agents";
import { currentMachineId } from "../../loop/currentMachine";
import { openSignInTerminal } from "../../loop/signInTerminal";
import { iconFromUrl, providerPresentation } from "../../loop/providers";
import { PromptCards } from "../chat/PromptCard";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { AgentAccountDialog } from "./AgentAccountDialog";
import { SignInTerminalDialog } from "./SignInTerminalDialog";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";

function reportError(title: string, cause: unknown) {
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title,
      description: cause instanceof Error ? cause.message : String(cause),
    }),
  );
}

export function AgentMark({ id, icon, className }: { id: string; icon?: string | undefined; className?: string }) {
  const Mark = icon ? iconFromUrl(icon) : providerPresentation(id).icon;
  const name = providerPresentation(id).label;
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/30 text-foreground/80",
        className,
      )}
    >
      {Mark ? <Mark className="size-4" /> : <span className="text-[11px] font-medium">{name.slice(0, 2)}</span>}
    </span>
  );
}

const STATE_DOT: Record<AgentRow["state"], string> = {
  ready: "bg-emerald-500",
  "not-required": "bg-emerald-500",
  "signed-out": "bg-amber-500",
  unknown: "bg-muted-foreground/50",
  error: "bg-destructive",
  off: "bg-muted-foreground/30",
};

function accountLine(agent: AgentRow): string | null {
  const active = agent.accounts.filter((account) => account.active !== false);
  const account = active[0] ?? agent.accounts[0];
  if (!account) return null;
  const who = account.email ?? account.name ?? account.organization ?? account.description;
  return who ? `${account.label} · ${who}` : account.label;
}

function headline(agent: AgentRow, checking: boolean): string {
  if (agent.busy) return agent.busy;
  switch (agent.state) {
    case "off":
      return "Off: not offered for new threads";
    case "ready":
      return accountLine(agent) ? `Signed in · ${accountLine(agent)}` : "Signed in";
    case "not-required":
      return "Ready, no sign-in needed";
    case "signed-out":
      return "Not signed in";
    case "error":
      return "Couldn't start";
    default:
      // The agent doesn't report sign-in (no `auth/status`): a turn will say.
      return checking ? "Checking…" : agent.authMethods.length > 0 ? "Installed · sign-in not reported" : "Ready";
  }
}

function versionLabel(agent: AgentRow): ReactNode {
  if (!agent.version) return null;
  return (
    <span className="tabular-nums">
      v{agent.version}
      {agent.updateAvailable && agent.latestVersion ? (
        <span className="text-blue-600 dark:text-blue-400"> → v{agent.latestVersion} available</span>
      ) : null}
    </span>
  );
}

const SOURCE_LABEL: Record<AgentRow["source"], string> = {
  bundled: "ships with oren",
  binary: "from the ACP registry",
  npx: "from the ACP registry · npm",
  uvx: "from the ACP registry · uv",
};

/** Starts a sign-in and, for one that runs in a terminal, opens it or says where to finish it. */
async function startSignIn(agent: AgentRow, methodId: string): Promise<void> {
  const { terminal, script, cwd } = await agentActions.signIn(agent.id, methodId);
  if (!terminal) return;
  if (script && cwd) return openSignInTerminal(agent, { script, cwd });
  const elsewhere = currentMachineId() !== null;
  toastManager.add(
    stackedThreadToast({
      type: "info",
      title: `Finish signing in to ${agent.name} in Terminal${elsewhere ? " on that machine" : ""}`,
      description: elsewhere ? "Then choose Check again here." : "oren checks again when you come back.",
    }),
  );
}

/** A new account signs in straight away when its agent has one way to: the reason it was added. */
function signInNewAccount(row: AgentRow) {
  const method = row.authMethods.length === 1 ? row.authMethods[0] : undefined;
  if (row.state !== "signed-out" || !method) return;
  startSignIn(row, method.id).catch((cause: unknown) => reportError(`Couldn't sign in to ${row.name}`, cause));
}

function AgentCard({ agent, base, checking }: { agent: AgentRow; base?: AgentRow | undefined; checking: boolean }) {
  const [pending, setPending] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"add" | "edit" | null>(null);
  const busy = pending !== null || agent.busy !== undefined;
  const isAccount = agent.account !== undefined;

  const run = async (label: string, action: () => Promise<unknown>, failure: string) => {
    setPending(label);
    try {
      await action();
    } catch (cause) {
      reportError(failure, cause);
    } finally {
      setPending(null);
    }
  };

  const signIn = (methodId: string) => run("Signing in…", () => startSignIn(agent, methodId), `Couldn't sign in to ${agent.name}`);

  const signedIn = agent.state === "ready";
  const showSignIn = agent.enabled && agent.authMethods.length > 0 && !signedIn;
  const showSignOut = agent.enabled && signedIn && agent.canLogout;

  return (
    <div className={cn("rounded-xl px-3 py-3 sm:px-4", isAccount && "ml-11 border-l border-border/50 py-2.5")} data-agent-id={agent.id}>
      <div className="flex items-start gap-3">
        <AgentMark id={agent.id} icon={agent.icon} />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex min-h-5 items-center gap-2">
            <h3 className="truncate text-sm font-medium text-foreground">{agent.name}</h3>
            <span className="text-xs text-muted-foreground/80">{versionLabel(agent)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            {busy ? (
              <Spinner className="size-3" />
            ) : (
              <span className={cn("size-1.5 shrink-0 rounded-full", STATE_DOT[agent.state])} />
            )}
            <span className="truncate">{pending ?? headline(agent, checking)}</span>
          </div>
          {agent.error && agent.state === "error" ? (
            <p className="line-clamp-3 text-xs break-words text-destructive/80">{agent.error}</p>
          ) : null}
          <p className="text-[11px] text-muted-foreground/80">{SOURCE_LABEL[agent.source]}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {canUpdate(agent) ? (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => void run("Updating…", () => agentActions.update(agent.id), `Couldn't update ${agent.name}`)}
            >
              Update
            </Button>
          ) : null}
          {showSignIn ? (
            agent.authMethods.length === 1 ? (
              <Button size="xs" variant="outline" disabled={busy} onClick={() => void signIn(agent.authMethods[0]!.id)}>
                Sign in
              </Button>
            ) : (
              <Menu>
                <MenuTrigger render={<Button size="xs" variant="outline" disabled={busy} />}>
                  Sign in
                  <ChevronDownIcon className="size-3 opacity-60" />
                </MenuTrigger>
                <MenuPopup align="end" className="w-72">
                  {agent.authMethods.map((method) => (
                    <MenuItem key={method.id} onClick={() => void signIn(method.id)}>
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm">{method.name}</span>
                        {method.description ? (
                          <span className="text-xs text-muted-foreground">{method.description}</span>
                        ) : null}
                      </span>
                    </MenuItem>
                  ))}
                </MenuPopup>
              </Menu>
            )
          ) : null}
          <Menu>
            <MenuTrigger
              render={<Button size="xs" variant="ghost" aria-label={`More for ${agent.name}`} disabled={pending !== null} />}
            >
              <ChevronDownIcon className="size-3.5" />
            </MenuTrigger>
            <MenuPopup align="end" className="w-52">
              <MenuItem
                onClick={() => void run("Checking…", () => agentActions.refresh(agent.id), `Couldn't check ${agent.name}`)}
              >
                Check again
              </MenuItem>
              {showSignOut ? (
                <MenuItem
                  onClick={() => void run("Signing out…", () => agentActions.signOut(agent.id), `Couldn't sign out of ${agent.name}`)}
                >
                  Sign out
                </MenuItem>
              ) : null}
              {signedIn && agent.authMethods.length > 0 ? (
                <MenuItem onClick={() => void signIn(agent.authMethods[0]!.id)}>Switch account…</MenuItem>
              ) : null}
              {isAccount ? (
                <>
                  <MenuItem onClick={() => setDialog("edit")}>Edit account…</MenuItem>
                  <MenuItem
                    onClick={() =>
                      void run("Removing…", () => agentActions.removeAccount(agent.id), `Couldn't remove ${agent.name}`)
                    }
                  >
                    Remove account{onMachine(currentMachineId())}
                  </MenuItem>
                </>
              ) : (
                <MenuItem onClick={() => setDialog("add")}>Add account…</MenuItem>
              )}
              {!isAccount && (!agent.builtin || agent.source !== "bundled") ? (
                <MenuItem
                  onClick={() =>
                    void run(
                      "Removing…",
                      () => agentActions.uninstall(agent.id),
                      `Couldn't remove ${agent.name}`,
                    )
                  }
                >
                  {agent.builtin ? "Go back to the version oren ships" : `Remove ${agent.name}${onMachine(currentMachineId())}`}
                </MenuItem>
              ) : null}
            </MenuPopup>
          </Menu>
          <Switch
            aria-label={`Use ${agent.name}`}
            checked={agent.enabled}
            disabled={pending !== null}
            onCheckedChange={(checked) =>
              void run(
                checked ? "Turning on…" : "Turning off…",
                () => agentActions.setEnabled(agent.id, Boolean(checked)),
                `Couldn't change ${agent.name}`,
              )
            }
          />
        </div>
      </div>
      <PromptCards sessionId={agentPromptSession(agent.id)} className="mt-3 ml-11 flex flex-col gap-2" />
      {dialog ? (
        <AgentAccountDialog
          agent={base ?? agent}
          {...(dialog === "edit" ? { account: agent } : {})}
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onAdded={signInNewAccount}
        />
      ) : null}
    </div>
  );
}

function RegistryRow({ agent }: { agent: RegistryAgentRow }) {
  const [installing, setInstalling] = useState(false);
  const install = async () => {
    setInstalling(true);
    try {
      await agentActions.install(agent.registryId);
      toastManager.add(stackedThreadToast({ type: "success", title: `${agent.name} added`, description: "Pick it from the model picker." }));
    } catch (cause) {
      reportError(`Couldn't install ${agent.name}`, cause);
    } finally {
      setInstalling(false);
    }
  };
  const link = agent.website ?? agent.repository;
  return (
    <div className="flex items-start gap-3 rounded-xl px-3 py-2.5 sm:px-4" data-registry-agent={agent.registryId}>
      <AgentMark id={agent.id} icon={agent.icon} className="size-7 rounded-md" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-foreground">{agent.name}</span>
          <span className="text-xs tabular-nums text-muted-foreground/80">v{agent.version}</span>
        </div>
        {agent.description ? (
          <p className="line-clamp-2 text-[13px] leading-[1.45] text-muted-foreground/80">{agent.description}</p>
        ) : null}
        {link ? (
          <a className="text-[11px] text-muted-foreground/80 hover:text-foreground hover:underline" href={link} target="_blank" rel="noreferrer">
            {link.replace(/^https?:\/\//, "")}
          </a>
        ) : null}
      </div>
      <div className="shrink-0">
        {agent.installed ? (
          <span className="text-xs text-muted-foreground">Added</span>
        ) : !agent.distribution ? (
          <span className="text-xs text-muted-foreground/80">Not for this computer</span>
        ) : (
          <Button size="xs" variant="outline" disabled={installing} onClick={() => void install()}>
            {installing ? <Spinner className="size-3" /> : null}
            {installing ? "Installing…" : "Install"}
          </Button>
        )}
      </div>
    </div>
  );
}

function AddAgents() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { agents, error, reload } = useAgentRegistry(open);
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = agents ?? [];
    if (!needle) return list;
    return list.filter((agent) =>
      [agent.name, agent.registryId, agent.description ?? ""].some((text) => text.toLowerCase().includes(needle)),
    );
  }, [agents, query]);

  if (!open) {
    return (
      <SettingsRow
        title="Add an agent"
        description="Install any agent from the ACP registry: Gemini CLI, GitHub Copilot, OpenCode, Cursor, goose, Qwen Code and more."
        control={
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            Browse agents
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 px-3 pb-2 sm:px-4">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground/80" />
          <Input
            autoFocus
            className="ps-8"
            placeholder="Search the ACP registry"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Button size="icon-sm" variant="ghost" aria-label="Reload the registry" onClick={() => void reload(true)}>
          <RefreshCwIcon className="size-3.5" />
        </Button>
      </div>
      {error ? <p className="px-3 text-sm text-destructive sm:px-4">Couldn't read the ACP registry: {error}</p> : null}
      {agents === null && !error ? (
        <div className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground sm:px-4">
          <Spinner className="size-3.5" /> Loading the ACP registry…
        </div>
      ) : null}
      {shown.map((agent) => (
        <RegistryRow key={agent.registryId} agent={agent} />
      ))}
      {agents !== null && shown.length === 0 ? (
        <p className="px-3 py-2 text-sm text-muted-foreground sm:px-4">No agent matches "{query}".</p>
      ) : null}
    </div>
  );
}

/** Updates every agent that has a newer version, one download at a time; one that fails doesn't stop the rest. */
function UpdateAllButton({ agents }: { agents: readonly AgentRow[] }) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const outdated = outdatedAgents(agents);
  // One on its own has its Update button right there.
  if (!progress && outdated.length < 2) return null;

  const updateAll = async () => {
    for (const [done, agent] of outdated.entries()) {
      setProgress({ done, total: outdated.length });
      await agentActions.update(agent.id).catch((cause: unknown) => reportError(`Couldn't update ${agent.name}`, cause));
    }
    setProgress(null);
  };

  return (
    <Button size="xs" variant="outline" disabled={progress !== null} onClick={() => void updateAll()}>
      {progress ? <Spinner className="size-3" /> : null}
      {progress ? `Updating ${progress.done + 1} of ${progress.total}…` : `Update all (${outdated.length})`}
    </Button>
  );
}

export function AgentSettingsPanel() {
  const { settings, set } = useAgentSettings();
  const { agents, checking, reload } = useAgents();

  return (
    <SettingsPageContainer>
      <SettingsSection
        id="agents"
        title="Agents"
        headerAction={
          <div className="flex items-center gap-1.5">
            <UpdateAllButton agents={agents ?? []} />
            <Button size="xs" variant="ghost" disabled={checking} onClick={() => void reload(true)}>
              {checking ? <Spinner className="size-3" /> : <RefreshCwIcon className="size-3.5" />}
              Check all
            </Button>
          </div>
        }
      >
        {agents === null ? (
          <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground sm:px-4">
            <Spinner className="size-3.5" /> Loading agents…
          </div>
        ) : (
          agents
            .filter((agent) => agent.account === undefined)
            .flatMap((agent) => [
              <AgentCard key={agent.id} agent={agent} checking={checking} />,
              ...agents
                .filter((account) => account.account?.agentId === agent.id)
                .map((account) => <AgentCard key={account.id} agent={account} base={agent} checking={checking} />),
            ])
        )}
      </SettingsSection>

      <SettingsSection id="add-agents" title="Add agents">
        <AddAgents />
      </SettingsSection>

      <SettingsSection id="compaction" title="Compaction">
        {settings.map((setting) => (
          <SettingsRow
            control={
              <Switch
                aria-label={setting.label}
                checked={setting.value}
                onCheckedChange={(checked) => void set(setting.key, Boolean(checked))}
              />
            }
            description={setting.description}
            key={setting.key}
            title={setting.label}
          />
        ))}
      </SettingsSection>
      <SignInTerminalDialog />
    </SettingsPageContainer>
  );
}
