/**
 * The ACP registry: the public list of agents that speak ACP, and how to get
 * each one (a release archive, an npm package or a Python package).
 *
 * https://agentclientprotocol.com/registry — the same list Zed and t3code
 * offer. Read at most once an hour and kept on disk, so Settings → Agents
 * still lists agents offline.
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const ACP_REGISTRY_URL = "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json";
const MAX_AGE_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;

export interface BinaryTarget {
  readonly archive: string;
  readonly cmd: string;
  readonly args?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  readonly sha256?: string;
}

export interface PackageDistribution {
  readonly package: string;
  readonly args?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
}

export interface RegistryAgent {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly repository?: string;
  readonly website?: string;
  readonly icon?: string;
  readonly authors?: readonly string[];
  readonly license?: string;
  readonly distribution: {
    readonly binary?: Readonly<Record<string, BinaryTarget>>;
    readonly npx?: PackageDistribution;
    readonly uvx?: PackageDistribution;
  };
}

export type DistributionKind = "binary" | "npx" | "uvx";

/** One way to run an agent on this machine. */
export type Distribution =
  | { readonly kind: "binary"; readonly target: BinaryTarget }
  | { readonly kind: "npx" | "uvx"; readonly pkg: PackageDistribution };

/** The registry's name for this machine: `darwin-aarch64`, `linux-x86_64`, `windows-x86_64`. */
export function platformTarget(platform: NodeJS.Platform = process.platform, arch: string = process.arch): string {
  const os = platform === "win32" ? "windows" : platform;
  const cpu = arch === "arm64" ? "aarch64" : arch === "x64" ? "x86_64" : arch;
  return `${os}-${cpu}`;
}

/**
 * How to run `agent` here. A native build first: it needs nothing else
 * installed. Then npm (oren always has a Node to run it with), then uv.
 */
export function distributionFor(agent: RegistryAgent, target: string = platformTarget()): Distribution | undefined {
  const binary = agent.distribution.binary?.[target];
  if (binary) return { kind: "binary", target: binary };
  if (agent.distribution.npx) return { kind: "npx", pkg: agent.distribution.npx };
  if (agent.distribution.uvx) return { kind: "uvx", pkg: agent.distribution.uvx };
  return undefined;
}

function isAgent(value: unknown): value is RegistryAgent {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["id"] === "string" &&
    typeof record["name"] === "string" &&
    typeof record["version"] === "string" &&
    !!record["distribution"] &&
    typeof record["distribution"] === "object"
  );
}

export function parseRegistry(text: string): RegistryAgent[] {
  const parsed = JSON.parse(text) as { agents?: unknown };
  return Array.isArray(parsed.agents) ? parsed.agents.filter(isAgent) : [];
}

export class AcpRegistry {
  readonly #cachePath: string;
  readonly #fetch: typeof fetch;
  #agents: RegistryAgent[] | undefined;
  #loading: Promise<RegistryAgent[]> | undefined;

  constructor(cachePath: string, fetchImpl: typeof fetch = fetch) {
    this.#cachePath = cachePath;
    this.#fetch = fetchImpl;
  }

  /** The registry, from disk when it is fresh; `refresh` asks the CDN regardless. */
  async agents(options: { refresh?: boolean } = {}): Promise<RegistryAgent[]> {
    if (!options.refresh && this.#agents && this.#fresh()) return this.#agents;
    if (!options.refresh && !this.#agents && this.#fresh()) {
      const cached = this.#readCache();
      if (cached) return (this.#agents = cached);
    }
    this.#loading ??= this.#download().finally(() => {
      this.#loading = undefined;
    });
    return this.#loading;
  }

  async find(id: string): Promise<RegistryAgent | undefined> {
    return (await this.agents()).find((agent) => agent.id === id);
  }

  async #download(): Promise<RegistryAgent[]> {
    try {
      const response = await this.#fetch(ACP_REGISTRY_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`ACP registry answered ${response.status}`);
      const text = await response.text();
      const agents = parseRegistry(text);
      mkdirSync(dirname(this.#cachePath), { recursive: true });
      writeFileSync(this.#cachePath, text);
      return (this.#agents = agents);
    } catch (error) {
      // Offline: the last copy, however old, beats an empty list.
      const cached = this.#agents ?? this.#readCache();
      if (cached) return (this.#agents = cached);
      throw error;
    }
  }

  #fresh(): boolean {
    try {
      return Date.now() - statSync(this.#cachePath).mtimeMs < MAX_AGE_MS;
    } catch {
      return false;
    }
  }

  #readCache(): RegistryAgent[] | undefined {
    try {
      return parseRegistry(readFileSync(this.#cachePath, "utf8"));
    } catch {
      return undefined;
    }
  }
}
