/**
 * The agents oren runs, and where each one's ACP adapter lives.
 *
 * Two kinds:
 *
 * - **Built in**: Claude Code and Codex. Their adapters are dependencies of
 *   the app, not `npx` downloads: an npx cache that half-installs (a folder
 *   with `node_modules` and no `package.json`) fails every launch until
 *   someone clears it by hand, and a Finder-launched app may have no npx on
 *   its PATH at all. Versions are pinned in package.json; "Update" in
 *   Settings installs a newer release next to oren's data, which then wins.
 *
 * - **Added from the ACP registry** (Gemini, Copilot, OpenCode, goose, …),
 *   installed under `~/.oren/agents/<id>/<version>` (see install.ts).
 *
 * Built-in ids match loop's provider ids for the same agents, so the
 * renderer's provider catalog already knows their names and icons. Registry
 * agents use the registry's id.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Settings } from "../store/settings.js";
import { listAccounts, type AgentAccount } from "./accounts.js";

/** An agent installed from the ACP registry: how to start it. */
export interface InstalledAgent {
  readonly registryId: string;
  readonly version: string;
  readonly distribution: "binary" | "npx" | "uvx";
  /** An executable, or a Node script when `node` is set. */
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  /** `command` is a JavaScript file to run with Node. */
  readonly node: boolean;
  /** The folder the install lives in; removing the agent removes it. */
  readonly dir?: string;
  readonly installedAt: number;
  /** What the registry said about it, so the list needs no network. */
  readonly name: string;
  readonly description?: string;
  readonly icon?: string;
}

export interface AgentSpec {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  /** The agent's mark (an SVG URL from the registry); built-ins draw their own. */
  readonly icon?: string;
  /** The agent's id in the ACP registry, where it has one. */
  readonly registryId?: string;
  readonly builtin: boolean;
  /** Built-ins: the npm package whose `bin` speaks ACP on stdio. */
  readonly adapter?: string;
  /** Set when a registry install runs this agent (always, for non-built-ins). */
  readonly installed?: InstalledAgent;
  /** An account of another agent (accounts.ts): that agent's id, and the account. */
  readonly baseId?: string;
  readonly account?: AgentAccount;
}


export const BUILTIN_AGENTS: readonly AgentSpec[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    description: "Anthropic's coding agent.",
    registryId: "claude-acp",
    builtin: true,
    adapter: "@agentclientprotocol/claude-agent-acp",
  },
  {
    id: "codex-cli",
    name: "Codex",
    description: "OpenAI's coding agent.",
    registryId: "codex-acp",
    builtin: true,
    adapter: "@agentclientprotocol/codex-acp",
  },
];

const INSTALLED_KEY = "agents.installed";
const DISABLED_KEY = "agents.disabled";

/** oren's id for a registry agent: a built-in's own id when it is one. */
export function agentIdForRegistry(registryId: string): string {
  return BUILTIN_AGENTS.find((spec) => spec.registryId === registryId)?.id ?? registryId;
}

export function installedAgents(settings: Settings): Record<string, InstalledAgent> {
  return settings.get<Record<string, InstalledAgent>>(INSTALLED_KEY) ?? {};
}

export function recordInstall(settings: Settings, agentId: string, installed: InstalledAgent | undefined): void {
  const next = { ...installedAgents(settings) };
  if (installed) next[agentId] = installed;
  else delete next[agentId];
  settings.set(INSTALLED_KEY, next);
}

export function disabledAgents(settings: Settings): ReadonlySet<string> {
  return new Set(settings.get<string[]>(DISABLED_KEY) ?? []);
}

export function setAgentEnabled(settings: Settings, agentId: string, enabled: boolean): void {
  const disabled = new Set(disabledAgents(settings));
  if (enabled) disabled.delete(agentId);
  else disabled.add(agentId);
  settings.set(DISABLED_KEY, disabled.size ? [...disabled] : undefined);
}

/** Names by id, kept from the last listing, for places with no store at hand (notifications). */
const names = new Map<string, string>(BUILTIN_AGENTS.map((spec) => [spec.id, spec.name]));

export function agentName(agentId: string | undefined): string | undefined {
  return agentId ? names.get(agentId) : undefined;
}

/** Every agent oren knows: the built-ins, those added from the registry, then their accounts. */
export function listAgents(settings: Settings): AgentSpec[] {
  const installed = installedAgents(settings);
  const builtins = BUILTIN_AGENTS.map((spec) => {
    const override = installed[spec.id];
    return override ? { ...spec, installed: override } : spec;
  });
  const added = Object.entries(installed)
    .filter(([id]) => !BUILTIN_AGENTS.some((spec) => spec.id === id))
    .map(([id, record]): AgentSpec => ({
      id,
      name: record.name,
      ...(record.description ? { description: record.description } : {}),
      ...(record.icon ? { icon: record.icon } : {}),
      registryId: record.registryId,
      builtin: false,
      installed: record,
    }));
  const agents = [...builtins, ...added];
  const accounts = listAccounts(settings).flatMap((account): AgentSpec[] => {
    const base = agents.find((spec) => spec.id === account.agentId);
    return base ? [{ ...base, id: account.id, name: `${base.name} · ${account.name}`, baseId: base.id, account }] : [];
  });
  const all = [...agents, ...accounts];
  for (const spec of all) names.set(spec.id, spec.name);
  return all;
}

/** An agent and every account of it: what a change to the agent's own setup restarts. */
export function withAccounts(settings: Settings, agentId: string): string[] {
  return [agentId, ...listAccounts(settings).filter((account) => account.agentId === agentId).map((account) => account.id)];
}

/** The agent `id` runs, from the settings: itself, or its account's agent. */
export function kindOf(settings: Settings, id: string): string {
  return listAccounts(settings).find((account) => account.id === id)?.agentId ?? id;
}

/** The agents new threads can use: everything not switched off in Settings. */
export function enabledAgents(settings: Settings): AgentSpec[] {
  const disabled = disabledAgents(settings);
  return listAgents(settings).filter((spec) => !disabled.has(spec.id));
}

export function agentSpec(settings: Settings, id: string): AgentSpec {
  const spec = listAgents(settings).find((agent) => agent.id === id);
  if (!spec) throw new Error(`Unknown agent: ${id}`);
  return spec;
}

/** A built-in's bundled adapter package manifest. */
function bundledManifest(spec: AgentSpec): { path: string; manifest: { version?: string; bin?: string | Record<string, string> } } {
  if (!spec.adapter) throw new Error(`${spec.name} has no bundled adapter`);
  // The runtime `require`, not `createRequire(import.meta.url)`: Bun's CJS
  // bundle bakes `import.meta.url` (and `__dirname`) to the build machine's
  // source path, so a packaged app resolved against a CI runner's checkout.
  const path = require.resolve(`${spec.adapter}/package.json`);
  return { path, manifest: JSON.parse(readFileSync(path, "utf8")) as { version?: string; bin?: string | Record<string, string> } };
}

/** The bundled adapter's entry script, read from its package's `bin`. */
export function adapterEntry(spec: AgentSpec): string {
  const { path, manifest } = bundledManifest(spec);
  const bin = typeof manifest.bin === "string" ? manifest.bin : Object.values(manifest.bin ?? {})[0];
  if (!bin) throw new Error(`${spec.adapter} has no bin to run`);
  return join(dirname(path), bin);
}

/** The version oren would run: an installed update's, else the bundled adapter's. */
export function agentVersion(spec: AgentSpec): string | undefined {
  if (spec.installed) return spec.installed.version;
  try {
    return bundledManifest(spec).manifest.version;
  } catch {
    return undefined;
  }
}
