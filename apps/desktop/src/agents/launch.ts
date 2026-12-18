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

export function adapterLaunch(spec: AgentSpec, env: NodeJS.ProcessEnv = agentEnvironment()): Launch {
  const entry = adapterEntry(spec);
  const node = findOnPath(process.platform === "win32" ? "node.exe" : "node", env["PATH"]);
  if (node) return { command: node, args: [entry], env };
  return { command: process.execPath, args: [entry], env: { ...env, ELECTRON_RUN_AS_NODE: "1" } };
}
