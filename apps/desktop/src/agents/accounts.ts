/**
 * More than one account for an agent: a second Claude Code for work, a
 * personal Codex. t3code's provider instances, the same idea.
 *
 * An account is the agent again under its own id, with its own name, its own
 * sign-in and its own environment. Everything oren keys by agent id — the
 * adapter pool, sessions, models, usage — already treats it as an agent of
 * its own, and a thread stays on the account it was started on. What keeps
 * the sign-in apart is the agent's home folder, which oren makes for the
 * account (accountHome.ts); for an agent whose home oren doesn't know, the
 * account's own environment variables are the way, as in t3code.
 *
 * No switching between accounts on a limit: t3code leaves that out on
 * purpose, as a risk to the accounts under the providers' terms, and so
 * does oren.
 */
import type { Settings } from "../store/settings.js";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import {
  accountHomeEnv,
  accountHomePath,
  accountHomeVariable,
  inheritedCredentials,
  prepareAccountHome,
} from "./accountHome.js";

export interface AgentAccount {
  /** The agent id threads and models use for this account. */
  readonly id: string;
  /** The agent it is an account of. */
  readonly agentId: string;
  readonly name: string;
  /** Extra variables its adapter starts with. */
  readonly env: Readonly<Record<string, string>>;
  readonly createdAt: number;
}

const ACCOUNTS_KEY = "agents.accounts";

/**
 * Between the agent's id and the account's. A slug never starts or ends
 * with `-`, so `--` can't come from either side, and it stays a legal
 * provider id for the window (`[a-zA-Z0-9_-]`); `_` is avoided because the
 * window reads `__` as `:`.
 */
const SEPARATOR = "--";

export function accountSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

export function listAccounts(settings: Settings): AgentAccount[] {
  return settings.get<AgentAccount[]>(ACCOUNTS_KEY) ?? [];
}

export function findAccount(settings: Settings, id: string): AgentAccount | undefined {
  return listAccounts(settings).find((account) => account.id === id);
}

/** A free id for `name` under `agentId`: `claude-code--work`, then `claude-code--work-2`. */
function freeId(taken: ReadonlySet<string>, agentId: string, name: string): string {
  const base = `${agentId}${SEPARATOR}${accountSlug(name) || "account"}`;
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Every name in `env` must be a variable name: a typo must not reach a spawn. */
export function checkedEnv(env: unknown): Record<string, string> {
  if (env === undefined || env === null) return {};
  if (typeof env !== "object" || Array.isArray(env)) throw new Error("env must be an object of variables");
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`"${name}" is not a variable name`);
    if (typeof value !== "string") throw new Error(`${name} must be text`);
    out[name] = value;
  }
  return out;
}

export function addAccount(
  settings: Settings,
  input: { readonly agentId: string; readonly name: string; readonly env?: Record<string, string> },
  takenIds: ReadonlySet<string>,
): AgentAccount {
  const name = input.name.trim();
  if (!name) throw new Error("An account needs a name");
  const accounts = listAccounts(settings);
  if (accounts.some((account) => account.agentId === input.agentId && account.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`There is already an account called ${name}`);
  }
  const taken = new Set([...takenIds, ...accounts.map((account) => account.id)]);
  const account: AgentAccount = {
    id: freeId(taken, input.agentId, name),
    agentId: input.agentId,
    name,
    env: input.env ?? {},
    createdAt: Date.now(),
  };
  settings.set(ACCOUNTS_KEY, [...accounts, account]);
  return account;
}

export function updateAccount(
  settings: Settings,
  id: string,
  change: { readonly name?: string; readonly env?: Record<string, string> },
): AgentAccount {
  const accounts = listAccounts(settings);
  const current = accounts.find((account) => account.id === id);
  if (!current) throw new Error(`No account ${id}`);
  const name = change.name?.trim();
  if (change.name !== undefined && !name) throw new Error("An account needs a name");
  const next: AgentAccount = { ...current, ...(name ? { name } : {}), ...(change.env ? { env: change.env } : {}) };
  settings.set(
    ACCOUNTS_KEY,
    accounts.map((account) => (account.id === id ? next : account)),
  );
  return next;
}

export function removeAccountRecord(settings: Settings, id: string): void {
  const next = listAccounts(settings).filter((account) => account.id !== id);
  settings.set(ACCOUNTS_KEY, next.length ? next : undefined);
}

/**
 * The account's home folder: one oren makes under `accountsRoot`, unless the
 * account names its own in the agent's variable (`CLAUDE_CONFIG_DIR` =
 * `~/.claude-work`, as t3code's instances do) — then that one, `~` expanded.
 */
export function accountFolder(account: AgentAccount, accountsRoot: string, env: NodeJS.ProcessEnv): string {
  const variable = accountHomeVariable(account.agentId);
  const chosen = variable ? account.env[variable]?.trim() : undefined;
  if (!chosen) return accountHomePath(accountsRoot, account.id);
  const home = env["HOME"] || homedir();
  return resolve(chosen === "~" ? home : chosen.startsWith("~/") ? join(home, chosen.slice(2)) : chosen);
}

/**
 * The environment an account's adapter starts in: its agent's, without the
 * inherited variables that would sign it in as someone else, then the
 * account's own variables, then its home folder's.
 */
export function accountEnvironment(account: AgentAccount, accountsRoot: string, env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const inherited = new Set(inheritedCredentials(account.agentId));
  const kept = Object.fromEntries(Object.entries(env).filter(([name]) => !inherited.has(name)));
  const merged = { ...kept, ...account.env };
  return { ...merged, ...accountHomeEnv(account.agentId, accountFolder(account, accountsRoot, env), merged) };
}

/** Lays out the account's home folder before its adapter starts. */
export function prepareAccount(account: AgentAccount, accountsRoot: string, env: NodeJS.ProcessEnv): Promise<void> {
  return prepareAccountHome(account.agentId, accountFolder(account, accountsRoot, env), env);
}
