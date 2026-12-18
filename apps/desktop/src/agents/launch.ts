/**
 * The command that starts an agent's adapter.
 *
 * Adapters are Node scripts, and both re-run whatever runtime started them
 * (`process.execPath`) for their own children. Electron can stand in for
 * Node (`ELECTRON_RUN_AS_NODE=1`), but that variable is inherited by every
 * command the agent then runs — an agent asked to `electron .` a project
 * would start Node instead. So the user's own `node` comes first, and
 * Electron-as-Node is the fallback for a machine without one.
 */
import { accessSync, constants } from "node:fs";
import { delimiter, join } from "node:path";

import { agentEnvironment } from "./environment.js";
import { adapterEntry, type AgentSpec } from "./registry.js";

export interface Launch {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: NodeJS.ProcessEnv;
}

/** The first executable named `name` on PATH. */
export function findOnPath(name: string, path: string | undefined): string | undefined {
  for (const dir of (path ?? "").split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, name);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Not here; keep looking.
    }
  }
  return undefined;
}

/** Runs a Node script with the user's node, or Electron standing in for it. */
function nodeLaunch(script: string, args: readonly string[], env: NodeJS.ProcessEnv): Launch {
  const node = findOnPath(process.platform === "win32" ? "node.exe" : "node", env["PATH"]);
  if (node) return { command: node, args: [script, ...args], env };
  return { command: process.execPath, args: [script, ...args], env: { ...env, ELECTRON_RUN_AS_NODE: "1" } };
}

/** How to start `spec`'s ACP adapter: an installed release when there is one, else the bundled one. */
export function adapterLaunch(spec: AgentSpec, env: NodeJS.ProcessEnv = agentEnvironment()): Launch {
  const installed = spec.installed;
  if (!installed) return nodeLaunch(adapterEntry(spec), [], env);
  const merged = { ...env, ...installed.env };
  if (installed.node) return nodeLaunch(installed.command, installed.args, merged);
  if (installed.distribution === "uvx") {
    const uvx = findOnPath(process.platform === "win32" ? "uvx.exe" : "uvx", env["PATH"]);
    if (!uvx) throw new Error(`${spec.name} needs uv (https://docs.astral.sh/uv/) — uvx is not on PATH`);
    return { command: uvx, args: [...installed.args], env: merged };
  }
  return { command: installed.command, args: [...installed.args], env: merged };
}

/**
 * The command a terminal sign-in method runs (ACP `AuthMethodTerminal`): the
 * agent's own launch, with the method's arguments and variables added.
 */
export function terminalAuthLaunch(
  spec: AgentSpec,
  method: { readonly args?: readonly string[]; readonly env?: Readonly<Record<string, string>> },
  env: NodeJS.ProcessEnv = agentEnvironment(),
): Launch {
  const base = adapterLaunch(spec, env);
  return { command: base.command, args: [...base.args, ...(method.args ?? [])], env: { ...base.env, ...method.env } };
}
