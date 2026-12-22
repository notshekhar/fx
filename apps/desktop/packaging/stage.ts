/**
 * Stages a clean app directory for the packager: the built `dist/`, a
 * package.json under oren's names, and a real `node_modules` holding just what
 * runs at runtime — the agents' ACP adapters and their dependency trees,
 * copied out of Bun's symlinked store (the packager cannot follow that
 * layout), and node-pty for the terminal. Everything else is bundled into
 * `dist/` already.
 */
import { cp, mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { stageNodePty } from "./nodePty.js";
import { runsOn, targetName, type PlatformFields, type Target } from "./target.js";

interface Manifest extends PlatformFields {
  readonly name: string;
  readonly version: string;
  readonly dependencies?: Record<string, string>;
  readonly optionalDependencies?: Record<string, string>;
}

/** Packages the app imports at runtime instead of having them bundled. */
const RUNTIME_PACKAGES = [
  "@agentclientprotocol/claude-agent-acp",
  "@agentclientprotocol/codex-acp",
  "@agentclientprotocol/sdk",
];

/**
 * The agents' native binaries, one npm package per platform. A target missing
 * one would package fine and then fail the first time that agent starts, so
 * staging refuses instead.
 */
const NATIVE_AGENT_PREFIXES = ["@anthropic-ai/claude-agent-sdk-"];
/**
 * Codex's native binary (362 MB on darwin-arm64, measured 2026-12-21) is not
 * shipped: oren downloads the pinned version the first time Codex starts
 * (src/agents/codexNative.ts). Its small `@openai/codex` wrapper still is.
 */
const DOWNLOADED_ON_FIRST_USE = /^@openai\/codex-/;
/** Source maps and type declarations: nothing reads them at runtime, ~7 MB across the staged packages. */
const DEV_ONLY_FILE = /\.(?:map|d\.[cm]?ts)$/;

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

export async function readManifest(packageDir: string): Promise<Manifest> {
  return JSON.parse(await readFile(join(packageDir, "package.json"), "utf8")) as Manifest;
}

/**
 * Where `name` resolves from `fromDir`, Node's way: the nearest
 * `node_modules/<name>` walking up. Undefined for an optional dependency
 * that was not installed.
 */
export async function resolvePackage(name: string, fromDir: string): Promise<string | undefined> {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (await exists(join(candidate, "package.json"))) return realpath(candidate);
    if (dirname(dir) === dir) return undefined;
  }
}

class Stager {
  /** Name → version of every package placed at the top level. */
  readonly placed = new Map<string, string>();

  constructor(
    private readonly stage: string,
    private readonly target: Target,
  ) {}

  /**
   * Copies `name` (resolved from `fromDir`) and its dependencies: at the top
   * level when that name is free or holds the same version, otherwise nested
   * under the package that needs it. Another platform's binary package is
   * skipped — the host's own is installed too, and would ship by mistake.
   */
  async add(name: string, fromDir: string, intoModules: string): Promise<void> {
    if (DOWNLOADED_ON_FIRST_USE.test(name)) return;
    const source = await resolvePackage(name, fromDir);
    if (!source) return;
    const manifest = await readManifest(source);
    if (!runsOn(manifest, this.target)) return;
    const topLevel = this.placed.get(name);
    if (topLevel === manifest.version) return;
    const target = topLevel === undefined ? join(this.stage, "node_modules", name) : join(intoModules, name);
    if (topLevel === undefined) this.placed.set(name, manifest.version);
    else if (await exists(target)) return;
    // Its own node_modules is skipped: the dependencies are staged one by one
    // below, each where Node will look for it.
    const ownModules = join(source, "node_modules");
    await cp(source, target, {
      recursive: true,
      dereference: true,
      filter: (path) => !path.startsWith(ownModules) && !DEV_ONLY_FILE.test(path),
    });
    const { dependencies = {}, optionalDependencies = {} } = manifest;
    for (const dependency of Object.keys({ ...dependencies, ...optionalDependencies })) {
      await this.add(dependency, source, join(target, "node_modules"));
    }
  }

  requireNativeAgents(): void {
    const staged = [...this.placed.keys()];
    const missing = NATIVE_AGENT_PREFIXES.filter((prefix) => !staged.some((name) => name.startsWith(prefix)));
    if (missing.length > 0) {
      throw new Error(
        `no ${targetName(this.target)} binary for ${missing.map((prefix) => `${prefix}*`).join(", ")} — ` +
          `fetch it with \`bun install --os=${this.target.platform} --cpu=${this.target.arch}\``,
      );
    }
  }
}

export interface StagedApp {
  readonly dir: string;
  readonly packageCount: number;
}

/** Builds `stage/` from `desktopDir`'s `dist/` and installed packages. */
export async function stageApp(desktopDir: string, target: Target, version: string): Promise<StagedApp> {
  const stage = join(desktopDir, "stage");
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  await cp(join(desktopDir, "dist"), join(stage, "dist"), { recursive: true });
  const stager = new Stager(stage, target);
  for (const name of RUNTIME_PACKAGES) await stager.add(name, desktopDir, join(stage, "node_modules"));
  stager.requireNativeAgents();
  const ptySource = await resolvePackage("node-pty", desktopDir);
  if (!ptySource) throw new Error("node-pty is not installed — run `bun install`");
  await stageNodePty(ptySource, join(stage, "node_modules", "node-pty"), target);
  const manifest = {
    name: "oren",
    productName: "oren",
    version,
    description: "A desktop app for Claude Code, Codex and any ACP agent",
    author: "notshekhar",
    main: "dist/main/index.cjs",
  };
  await writeFile(join(stage, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return { dir: stage, packageCount: stager.placed.size };
}
