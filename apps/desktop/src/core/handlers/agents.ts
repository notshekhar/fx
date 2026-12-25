/**
 * Settings → Agents: every agent oren can run, whether it is installed, up to
 * date and signed in, and the actions on it — add one from the ACP registry,
 * update, remove, switch off, sign in and out.
 *
 * Sign-in is the agent's own, over ACP: `auth/status` says whether it is
 * signed in and as whom, `authenticate` runs a sign-in the agent handles
 * itself (Codex's ChatGPT login opens the browser), and a terminal method
 * (Claude's `claude auth login`) runs in Terminal because it is interactive, or
 * in oren's own terminal when asked for from another machine.
 * `logout` signs out.
 */
import { homedir } from "node:os";

import type { AuthAccount, AuthMethod, AuthStatusResponse } from "@agentclientprotocol/sdk";

import type { AgentCredential } from "../../acp/connection.js";
import type { AcpRegistry, RegistryAgent } from "../../agents/acpRegistry.js";
import { distributionFor } from "../../agents/acpRegistry.js";
import { accountHomeVariable, removeAccountHome } from "../../agents/accountHome.js";
import { addAccount, checkedEnv, listAccounts, removeAccountRecord, updateAccount } from "../../agents/accounts.js";
import { installAgent, pruneVersions } from "../../agents/install.js";
import { terminalAuthLaunch, type Launch } from "../../agents/launch.js";
import type { NativePrograms } from "../../agents/nativePrograms.js";
import {
  agentIdForRegistry,
  agentSpec,
  agentVersion,
  disabledAgents,
  listAgents,
  recordInstall,
  setAgentEnabled,
  withAccounts,
  type AgentSpec,
} from "../../agents/registry.js";
import { forgetOptions } from "../knownOptions.js";
import { optionalString, requireString, type CoreDeps, type HandlerTable } from "./table.js";

/** What managing agents needs of the machine; main.ts supplies it, a test fakes it. */
export interface AgentHost {
  readonly registry: AcpRegistry;
  /** Where registry agents are installed (`~/.oren/agents`). */
  readonly root: string;
  /** Where each account's home folder is (`~/.oren/accounts`). */
  readonly accountsRoot: string;
  /** The environment agents and installers run in (login-shell PATH). */
  readonly env: (agentId?: string) => NodeJS.ProcessEnv;
  /** The programs built-in agents download on their first start (agents/nativePrograms.ts). */
  readonly programs?: Pick<NativePrograms, "isMissing" | "ready" | "removeUnused">;
  /** Runs an interactive command in a terminal window. */
  readonly openTerminal: (launch: Launch, title: string) => Promise<void>;
  /** Writes that command as a script for a terminal of oren's own, and gives its path. */
  readonly writeTerminalScript: (launch: Launch, title: string) => string;
  /** Tells the renderer an agent's row changed. */
  readonly changed: (agentId: string) => void;
}

export type AgentState = "ready" | "signed-out" | "not-required" | "unknown" | "error" | "off";

export interface AgentRow {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly icon?: string;
  readonly builtin: boolean;
  readonly registryId?: string;
  readonly enabled: boolean;
  /** Where the running build came from. */
  readonly source: "bundled" | "binary" | "npx" | "uvx";
  readonly version?: string;
  readonly latestVersion?: string;
  readonly updateAvailable: boolean;
  readonly state: AgentState;
  readonly accounts: readonly AuthAccount[];
  readonly authMethods: readonly { id: string; name: string; description?: string; terminal: boolean }[];
  readonly canLogout: boolean;
  readonly error?: string;
  /** Something in progress: "Installing…", "Signing in…". */
  readonly busy?: string;
  /** How much of its program has been downloaded, 0 to 1, while `busy` is that download. */
  readonly downloaded?: number;
  /** The variable oren points at an account's own folder, so its sign-in stays apart; absent when oren knows none. */
  readonly homeVariable?: string;
  /** Set on an account's row: the agent it belongs to, its own name and variables. */
  readonly account?: { readonly agentId: string; readonly name: string; readonly env: Readonly<Record<string, string>> };
}

export interface RegistryRow {
  readonly id: string;
  readonly registryId: string;
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly icon?: string;
  readonly repository?: string;
  readonly website?: string;
  readonly distribution?: "binary" | "npx" | "uvx";
  readonly installed: boolean;
}

/** How long a status check waits for an adapter to start and answer. */
const CHECK_TIMEOUT_MS = 20_000;

/** Numeric dotted compare; a non-numeric part compares as text. */
export function compareVersions(a: string, b: string): number {
  const left = a.replace(/^v/, "").split(/[.+-]/);
  const right = b.replace(/^v/, "").split(/[.+-]/);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const x = left[index] ?? "0";
    const y = right[index] ?? "0";
    const nx = Number(x);
    const ny = Number(y);
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) {
      if (nx !== ny) return nx < ny ? -1 : 1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} took too long to answer`)), ms)),
  ]);
}

function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : typeof error === "object" && error && "message" in error ? String((error as { message: unknown }).message) : String(error);
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
}

/**
 * ACP's state, corrected by the adapter's own credential report: Codex behind
 * a custom gateway says "unauthenticated" yet runs fine.
 */
function stateOf(status: AuthStatusResponse | undefined, credential?: AgentCredential): AgentState {
  if (credential && credential.kind !== "none" && status?.state !== "authenticated") return "ready";
  switch (status?.state) {
    case "authenticated":
      return "ready";
    case "unauthenticated":
      return "signed-out";
    case "not_required":
      return "not-required";
    default:
      return "unknown";
  }
}

const withHomeVariable = (variable: string | undefined) => (variable ? { homeVariable: variable } : {});

export function agentHandlers(deps: CoreDeps, host: AgentHost): HandlerTable {
  const { settings } = deps.store;
  const busy = new Map<string, string>();
  const downloads = new Map<string, number>();
  const errors = new Map<string, string>();
  const methods = new Map<string, readonly AuthMethod[]>();
  const logout = new Map<string, boolean>();
  const versions = new Map<string, string>();

  const setBusy = (agentId: string, message: string | undefined) => {
    if (message) busy.set(agentId, message);
    else busy.delete(agentId);
    host.changed(agentId);
  };

  /** News for the row, once a whole percent has been added: the bytes come in by the thousand. */
  const setDownloaded = (agentId: string, part: number) => {
    const percent = Math.floor(part * 100) / 100;
    if (downloads.get(agentId) === percent) return;
    downloads.set(agentId, percent);
    host.changed(agentId);
  };

  /** Downloads the agent's program with its row saying so, then checks it. */
  const fetchProgram = async (agentId: string): Promise<void> => {
    if (busy.has(agentId)) return;
    setBusy(agentId, "Downloading…");
    try {
      await host.programs?.ready(agentId, (part) => setDownloaded(agentId, part));
      downloads.delete(agentId);
      setBusy(agentId, "Checking…");
      await check(agentId);
    } catch (error) {
      errors.set(agentId, messageOf(error));
    } finally {
      downloads.delete(agentId);
      setBusy(agentId, undefined);
    }
  };

  /** Starts the adapter if need be and asks whether it is signed in. */
  const check = async (agentId: string): Promise<void> => {
    // A download outlasts CHECK_TIMEOUT_MS, and must not hold up the list: the row changes when it is done.
    if (host.programs?.isMissing(agentId)) {
      void fetchProgram(agentId);
      return;
    }
    try {
      const { agent } = await withTimeout(deps.pool.get(agentId), CHECK_TIMEOUT_MS, "The agent");
      methods.set(agentId, agent.authMethods ?? []);
      logout.set(agentId, agent.canLogout === true);
      if (agent.info?.version) versions.set(agentId, agent.info.version);
      const status = agent.authStatus ? await withTimeout(agent.authStatus(), CHECK_TIMEOUT_MS, "The agent") : undefined;
      deps.pool.rememberAuth(agentId, status);
      errors.delete(agentId);
    } catch (error) {
      errors.set(agentId, messageOf(error));
    }
  };

  const latest = async (): Promise<Map<string, RegistryAgent>> => {
    try {
      return new Map((await host.registry.agents()).map((agent) => [agent.id, agent]));
    } catch {
      return new Map();
    }
  };

  const rowOf = (spec: AgentSpec, registry: Map<string, RegistryAgent>, disabled: ReadonlySet<string>): AgentRow => {
    const enabled = !disabled.has(spec.id);
    const version = spec.installed?.version ?? versions.get(spec.id) ?? agentVersion(spec);
    const entry = spec.registryId ? registry.get(spec.registryId) : undefined;
    const updateAvailable = !!(entry && version && compareVersions(version, entry.version) < 0 && distributionFor(entry));
    const error = errors.get(spec.id);
    const status = deps.pool.lastAuth(spec.id);
    const credential = deps.pool.lastCredential(spec.id);
    const accounts: AuthAccount[] =
      status?.accounts?.length || !credential || credential.kind === "none"
        ? (status?.accounts ?? [])
        : [
            {
              label: credential.label ?? credential.kind,
              ...(credential.detail ? { description: credential.detail } : {}),
              ...(credential.email ? { email: credential.email } : {}),
              active: true,
            },
          ];
    const busyMessage = busy.get(spec.id);
    const downloaded = downloads.get(spec.id);
    const icon = spec.icon ?? entry?.icon;
    return {
      id: spec.id,
      name: spec.name,
      ...(spec.description ? { description: spec.description } : {}),
      ...(icon ? { icon } : {}),
      builtin: spec.builtin,
      ...(spec.registryId ? { registryId: spec.registryId } : {}),
      enabled,
      source: spec.installed?.distribution ?? "bundled",
      ...(version ? { version } : {}),
      ...(entry ? { latestVersion: entry.version } : {}),
      updateAvailable,
      state: !enabled ? "off" : error ? "error" : stateOf(status, credential),
      accounts,
      authMethods: (methods.get(spec.id) ?? []).map((method) => ({
        id: method.id,
        name: method.name,
        ...(method.description ? { description: method.description } : {}),
        terminal: "type" in method && method.type === "terminal",
      })),
      canLogout: logout.get(spec.id) === true,
      ...(error ? { error } : {}),
      ...(busyMessage ? { busy: busyMessage } : {}),
      ...(downloaded === undefined ? {} : { downloaded }),
      ...withHomeVariable(accountHomeVariable(spec.baseId ?? spec.id)),
      ...(spec.account
        ? { account: { agentId: spec.account.agentId, name: spec.account.name, env: spec.account.env } }
        : {}),
    };
  };

  const row = async (agentId: string): Promise<AgentRow> =>
    rowOf(agentSpec(settings, agentId), await latest(), disabledAgents(settings));

  /** Restarts the adapter so it runs the new build or credentials — unless it is in use. */
  const restart = (agentId: string) => deps.pool.retireUnlessBusy(agentId);

  /**
   * The agent's build changed: it and its accounts all run it, so all of them
   * restart, and the picker's models are read again from the new one.
   */
  const buildChanged = async (agentId: string): Promise<void> => {
    const ids = withAccounts(settings, agentId);
    await Promise.all(ids.map(restart));
    const disabled = disabledAgents(settings);
    for (const id of ids) if (!disabled.has(id)) void deps.optionsReader.read(id);
    // A busy adapter still runs the old program, which it may start again; oren's next launch deletes it.
    if (!ids.some((id) => deps.pool.isOutdated(id))) host.programs?.removeUnused();
  };

  const install = async (registryId: string): Promise<AgentRow> => {
    const entry = await host.registry.find(registryId);
    if (!entry) throw new Error(`No agent ${registryId} in the ACP registry`);
    const agentId = agentIdForRegistry(registryId);
    if (busy.has(agentId)) throw new Error(`${entry.name} is busy: ${busy.get(agentId)}`);
    setBusy(agentId, `Installing ${entry.version}…`);
    try {
      const installed = await installAgent(entry, {
        root: host.root,
        agentId,
        env: host.env(),
        onProgress: (message) => setBusy(agentId, message),
      });
      recordInstall(settings, agentId, installed);
      pruneVersions(host.root, agentId, installed.dir ? entry.version : undefined);
      errors.delete(agentId);
      versions.delete(agentId);
      await buildChanged(agentId);
    } finally {
      setBusy(agentId, undefined);
    }
    await check(agentId);
    host.changed(agentId);
    return row(agentId);
  };

  /** An account goes: its adapter, its record and its folder, which holds its sign-in. */
  const removeAccount = async (accountId: string): Promise<void> => {
    await deps.pool.retire(accountId);
    removeAccountRecord(settings, accountId);
    setAgentEnabled(settings, accountId, true);
    forgetOptions(settings, accountId);
    settings.set(`agent.${accountId}.commands`, undefined);
    deps.pool.rememberAuth(accountId, undefined);
    errors.delete(accountId);
    await removeAccountHome(host.accountsRoot, accountId);
    host.changed(accountId);
  };

  /** Settings → Agents → Add account: another sign-in for an agent, under a name of its own. */
  const accountHandlers = (): HandlerTable => ({
    "agents.addAccount": async (params) => {
      const agentId = requireString(params, "agentId");
      const spec = agentSpec(settings, agentId);
      if (spec.account) throw new Error("Add the account to the agent itself");
      const taken = new Set(listAgents(settings).map((candidate) => candidate.id));
      const account = addAccount(
        settings,
        { agentId, name: requireString(params, "name"), env: checkedEnv(params["env"]) },
        taken,
      );
      host.changed(account.id);
      await check(account.id);
      return row(account.id);
    },
    /** A new name, or new variables: the adapter restarts with them unless it is working. */
    "agents.updateAccount": async (params) => {
      const accountId = requireString(params, "agentId");
      const name = optionalString(params, "name");
      updateAccount(settings, accountId, {
        ...(name !== undefined ? { name } : {}),
        ...(params["env"] !== undefined ? { env: checkedEnv(params["env"]) } : {}),
      });
      await restart(accountId);
      host.changed(accountId);
      return row(accountId);
    },
    "agents.removeAccount": async (params) => {
      const accountId = requireString(params, "agentId");
      const spec = agentSpec(settings, accountId);
      if (!spec.account) throw new Error(`${spec.name} is not an account`);
      if (deps.turns.runningOn(accountId)) throw new Error(`${spec.name} is working on a turn; stop it first`);
      // Its sign-in may live outside the folder too (Claude's keychain entry): sign out first where the agent can.
      await signOutQuietly(accountId);
      await removeAccount(accountId);
      return { ok: true };
    },
  });

  /** Best effort: an account that can't sign out, or isn't signed in, is removed all the same. */
  const signOutQuietly = async (agentId: string): Promise<void> => {
    try {
      const { agent } = await withTimeout(deps.pool.get(agentId), CHECK_TIMEOUT_MS, "The agent");
      if (agent.logout && agent.canLogout === true) await withTimeout(agent.logout(), CHECK_TIMEOUT_MS, "Signing out");
    } catch {
      // Nothing more to do: the folder goes next.
    }
  };

  return {
    "agents.list": async (params) => {
      const all = listAgents(settings);
      const disabled = disabledAgents(settings);
      if (params["check"] === true) {
        await Promise.all(all.filter((spec) => !disabled.has(spec.id) && !busy.has(spec.id)).map((spec) => check(spec.id)));
      }
      const registry = await latest();
      return all.map((spec) => rowOf(spec, registry, disabled));
    },

    "agents.registry": async (params) => {
      const agents = await host.registry.agents({ refresh: params["refresh"] === true });
      const have = new Set(listAgents(settings).filter((spec) => !spec.builtin).map((spec) => spec.id));
      return agents
        .map((agent): RegistryRow => {
          const id = agentIdForRegistry(agent.id);
          const distribution = distributionFor(agent)?.kind;
          return {
            id,
            registryId: agent.id,
            name: agent.name,
            version: agent.version,
            ...(agent.description ? { description: agent.description } : {}),
            ...(agent.icon ? { icon: agent.icon } : {}),
            ...(agent.repository ? { repository: agent.repository } : {}),
            ...(agent.website ? { website: agent.website } : {}),
            ...(distribution ? { distribution } : {}),
            installed: have.has(id) || id !== agent.id,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    "agents.install": (params) => install(requireString(params, "registryId")),

    "agents.update": async (params) => {
      const spec = agentSpec(settings, requireString(params, "agentId"));
      if (!spec.registryId) throw new Error(`${spec.name} is not in the ACP registry`);
      return install(spec.registryId);
    },

    /** A registry agent goes; a built-in goes back to the version oren pins. */
    "agents.uninstall": async (params) => {
      const agentId = requireString(params, "agentId");
      const spec = agentSpec(settings, agentId);
      if (spec.account) throw new Error(`${spec.name} is an account; remove the account instead`);
      if (deps.turns.runningOn(agentId)) throw new Error(`${spec.name} is working on a turn; stop it first`);
      if (!spec.installed) throw new Error(`${spec.name} is built in and can't be removed — switch it off instead`);
      await deps.pool.retire(agentId);
      recordInstall(settings, agentId, undefined);
      pruneVersions(host.root, agentId);
      errors.delete(agentId);
      versions.delete(agentId);
      deps.pool.rememberAuth(agentId, undefined);
      if (!spec.builtin) {
        for (const account of listAccounts(settings).filter((candidate) => candidate.agentId === agentId)) {
          await removeAccount(account.id);
        }
        setAgentEnabled(settings, agentId, true);
        forgetOptions(settings, agentId);
        settings.set(`agent.${agentId}.commands`, undefined);
      } else {
        await buildChanged(agentId);
      }
      host.changed(agentId);
      return { ok: true };
    },

    "agents.setEnabled": async (params) => {
      const agentId = requireString(params, "agentId");
      agentSpec(settings, agentId);
      const enabled = params["enabled"] === true;
      setAgentEnabled(settings, agentId, enabled);
      if (!enabled) await restart(agentId);
      host.changed(agentId);
      return row(agentId);
    },

    /** Asks again, from a fresh adapter: a sign-in done in Terminal is only read at start. */
    "agents.refresh": async (params) => {
      const agentId = requireString(params, "agentId");
      agentSpec(settings, agentId);
      await restart(agentId);
      void deps.optionsReader.read(agentId);
      await check(agentId);
      return row(agentId);
    },

    ...accountHandlers(),

    "agents.signIn": async (params) => {
      const agentId = requireString(params, "agentId");
      const spec = agentSpec(settings, agentId);
      const { agent } = await deps.pool.get(agentId);
      const all = agent.authMethods ?? [];
      const methodId = optionalString(params, "methodId") ?? all[0]?.id;
      const method = all.find((candidate) => candidate.id === methodId);
      if (!method) throw new Error(`${spec.name} has no sign-in method ${methodId ?? ""}`.trim());
      if ("type" in method && method.type === "terminal") {
        const terminal = method as AuthMethod & { args?: string[]; env?: Record<string, string> };
        const launch = terminalAuthLaunch(spec, terminal, host.env(agentId));
        const title = `Sign in to ${spec.name}`;
        // Asked from another machine, a window opened here would be out of the person's reach.
        if (params["inOren"] === true) {
          return { terminal: true, script: host.writeTerminalScript(launch, title), cwd: homedir(), row: await row(agentId) };
        }
        await host.openTerminal(launch, title);
        return { terminal: true, row: await row(agentId) };
      }
      setBusy(agentId, `Signing in with ${method.name}…`);
      try {
        await agent.authenticate?.(method.id);
      } finally {
        setBusy(agentId, undefined);
      }
      await check(agentId);
      host.changed(agentId);
      return { terminal: false, row: await row(agentId) };
    },

    "agents.signOut": async (params) => {
      const agentId = requireString(params, "agentId");
      const spec = agentSpec(settings, agentId);
      const { agent } = await deps.pool.get(agentId);
      if (!agent.logout || agent.canLogout !== true) throw new Error(`${spec.name} can't sign out from oren`);
      await agent.logout();
      await restart(agentId);
      await check(agentId);
      host.changed(agentId);
      return row(agentId);
    },
  };
}
