/**
 * The agents fx runs, and where each one's ACP adapter lives.
 *
 * The adapters are dependencies of the app, not `npx` downloads: an npx
 * cache that half-installs (a folder with `node_modules` and no
 * `package.json`) fails every launch until someone clears it by hand, and a
 * Finder-launched app may have no npx on its PATH at all. Versions are pinned
 * in package.json so an adapter release can't change behaviour under us.
 *
 * Ids match loop's provider ids for the same agents, so the renderer's
 * provider catalog already knows their names and icons.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export interface AgentSpec {
  readonly id: string;
  readonly name: string;
  /** The npm package whose `bin` speaks ACP on stdio. */
  readonly adapter: string;
}

export const AGENTS: readonly AgentSpec[] = [
  { id: "claude-code", name: "Claude Code", adapter: "@agentclientprotocol/claude-agent-acp" },
  { id: "codex-cli", name: "Codex", adapter: "@agentclientprotocol/codex-acp" },
];

export function agentSpec(id: string): AgentSpec {
  const spec = AGENTS.find((agent) => agent.id === id);
  if (!spec) throw new Error(`Unknown agent: ${id}`);
  return spec;
}

/** The adapter's entry script, read from its package's `bin`. */
export function adapterEntry(spec: AgentSpec): string {
  const manifestPath = createRequire(import.meta.url).resolve(`${spec.adapter}/package.json`);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { bin?: string | Record<string, string> };
  const bin = typeof manifest.bin === "string" ? manifest.bin : Object.values(manifest.bin ?? {})[0];
  if (!bin) throw new Error(`${spec.adapter} has no bin to run`);
  return join(dirname(manifestPath), bin);
}
