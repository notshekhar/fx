/**
 * Installs an agent from the ACP registry under `<root>/<agentId>/<version>`.
 *
 * - **binary**: the release archive for this machine, checked against the
 *   registry's sha256, unpacked with the system's `tar`/`unzip`.
 * - **npx**: the exact package version, installed with npm (bun when there
 *   is no npm) into the folder — not run through `npx`, whose cache can
 *   half-install and then fail every launch (see registry.ts).
 * - **uvx**: nothing to download ahead of time; uv fetches and caches the
 *   pinned package on first launch. Needs `uvx` on PATH.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";

import { distributionFor, type RegistryAgent } from "./acpRegistry.js";
import { findOnPath } from "./launch.js";
import type { InstalledAgent } from "./registry.js";

const run = promisify(execFile);
const INSTALL_TIMEOUT_MS = 10 * 60 * 1000;

export interface InstallOptions {
  readonly root: string;
  readonly agentId: string;
  readonly env: NodeJS.ProcessEnv;
  readonly fetch?: typeof fetch;
  readonly onProgress?: (message: string) => void;
}

/** `@scope/name@1.2.3` → `@scope/name`. */
export function packageName(spec: string): string {
  const at = spec.lastIndexOf("@");
  return at > 0 ? spec.slice(0, at) : spec;
}

function isNodeScript(path: string): boolean {
  if (/\.(c|m)?js$/.test(path)) return true;
  try {
    const head = readFileSync(path, "utf8").slice(0, 200).split("\n")[0] ?? "";
    return head.startsWith("#!") && head.includes("node");
  } catch {
    return false;
  }
}

async function installNpmPackage(spec: string, dir: string, env: NodeJS.ProcessEnv): Promise<void> {
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "oren-agent", private: true }, null, 2));
  const npm = findOnPath(process.platform === "win32" ? "npm.cmd" : "npm", env["PATH"]);
  if (npm) {
    await run(npm, ["install", "--no-audit", "--no-fund", "--omit=dev", "--prefix", dir, spec], {
      cwd: dir,
      env,
      timeout: INSTALL_TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
    });
    return;
  }
  const bun = findOnPath(process.platform === "win32" ? "bun.exe" : "bun", env["PATH"]);
  if (bun) {
    await run(bun, ["add", "--cwd", dir, spec], { cwd: dir, env, timeout: INSTALL_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 });
    return;
  }
  throw new Error("Installing this agent needs npm (Node.js) or bun on PATH");
}

/** The package's executable: the bin named after the package, else its first. */
function npmBin(dir: string, name: string): { command: string; node: boolean } {
  const manifestPath = join(dir, "node_modules", name, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { bin?: string | Record<string, string> };
  const bins = typeof manifest.bin === "string" ? { [basename(name)]: manifest.bin } : (manifest.bin ?? {});
  const entry = bins[basename(name)] ?? Object.values(bins)[0];
  if (!entry) throw new Error(`${name} has no executable`);
  const script = join(dirname(manifestPath), entry);
  if (isNodeScript(script)) return { command: script, node: true };
  chmodSync(script, 0o755);
  return { command: script, node: false };
}

async function download(url: string, fetchImpl: typeof fetch): Promise<Buffer> {
  const response = await fetchImpl(url, { redirect: "follow", signal: AbortSignal.timeout(INSTALL_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function unpack(archive: string, dir: string): Promise<void> {
  if (/\.zip$/i.test(archive)) {
    await run("unzip", ["-q", "-o", archive, "-d", dir], { timeout: INSTALL_TIMEOUT_MS });
  } else if (/\.(tar\.gz|tgz|tar\.xz|tar\.bz2|tar)$/i.test(archive)) {
    await run("tar", ["-xf", archive, "-C", dir], { timeout: INSTALL_TIMEOUT_MS });
  }
  // Anything else is the executable itself, already where it belongs.
}

export async function installAgent(agent: RegistryAgent, options: InstallOptions): Promise<InstalledAgent> {
  const distribution = distributionFor(agent);
  if (!distribution) throw new Error(`${agent.name} has no build for this computer`);
  const agentRoot = join(options.root, options.agentId);
  const dir = join(agentRoot, agent.version);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const progress = options.onProgress ?? (() => undefined);
  const common = {
    registryId: agent.id,
    version: agent.version,
    installedAt: Date.now(),
    name: agent.name,
    ...(agent.description ? { description: agent.description } : {}),
    ...(agent.icon ? { icon: agent.icon } : {}),
  };

  try {
    if (distribution.kind === "binary") {
      const { target } = distribution;
      progress(`Downloading ${agent.name} ${agent.version}…`);
      const bytes = await download(target.archive, options.fetch ?? fetch);
      if (target.sha256) {
        const actual = createHash("sha256").update(bytes).digest("hex");
        if (actual.toLowerCase() !== target.sha256.toLowerCase()) {
          throw new Error(`${agent.name}'s download did not match its checksum`);
        }
      }
      const archiveName = basename(new URL(target.archive).pathname) || "agent";
      const archivePath = join(dir, archiveName);
      writeFileSync(archivePath, bytes);
      progress(`Unpacking ${agent.name}…`);
      await unpack(archivePath, dir);
      const command = join(dir, target.cmd.replace(/^\.\//, ""));
      if (!existsSync(command)) throw new Error(`${agent.name}'s archive has no ${target.cmd}`);
      chmodSync(command, 0o755);
      if (command !== archivePath) rmSync(archivePath, { force: true });
      return { ...common, distribution: "binary", command, args: [...(target.args ?? [])], env: { ...target.env }, node: false, dir };
    }

    if (distribution.kind === "npx") {
      const { pkg } = distribution;
      progress(`Installing ${pkg.package}…`);
      await installNpmPackage(pkg.package, dir, options.env);
      const bin = npmBin(dir, packageName(pkg.package));
      return { ...common, distribution: "npx", ...bin, args: [...(pkg.args ?? [])], env: { ...pkg.env }, dir };
    }

    const { pkg } = distribution;
    if (!findOnPath(process.platform === "win32" ? "uvx.exe" : "uvx", options.env["PATH"])) {
      throw new Error(`${agent.name} needs uv — install it from https://docs.astral.sh/uv/ and try again`);
    }
    rmSync(dir, { recursive: true, force: true });
    return { ...common, distribution: "uvx", command: "uvx", args: [pkg.package, ...(pkg.args ?? [])], env: { ...pkg.env }, node: false };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

/** Removes every installed version of `agentId` except `keep`. */
export function pruneVersions(root: string, agentId: string, keep?: string): void {
  const agentRoot = join(root, agentId);
  if (!existsSync(agentRoot)) return;
  for (const entry of readdirSync(agentRoot)) {
    if (entry !== keep) rmSync(join(agentRoot, entry), { recursive: true, force: true });
  }
  if (!keep) rmSync(agentRoot, { recursive: true, force: true });
}
