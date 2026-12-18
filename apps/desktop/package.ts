/**
 * Packages fx as a desktop app (`release/fx-<platform>-<arch>/`).
 *
 * build → stage → package. Staging makes a clean app directory: the built
 * `dist/`, a package.json under fx's names, and a real `node_modules` with
 * just what runs at runtime — the agents' ACP adapters and their dependency
 * trees, copied out of Bun's symlinked store (the packager cannot follow
 * that layout). Everything else is bundled into `dist/` already.
 *
 * No asar: the adapters run as separate processes, on the user's `node`,
 * which cannot read inside an asar archive — and Claude's adapter starts a
 * native `claude` binary that must be a real file to execute.
 */
import { $ } from "bun";
import { packager } from "@electron/packager";
import { cp, mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const stage = join(here, "stage");
const release = join(here, "release");

interface Manifest {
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

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

async function manifestOf(packageDir: string): Promise<Manifest> {
  return JSON.parse(await readFile(join(packageDir, "package.json"), "utf8")) as Manifest;
}

/**
 * Where `name` resolves from `fromDir`, Node's way: the nearest
 * `node_modules/<name>` walking up. Undefined for an optional dependency
 * that was not installed (another platform's binary).
 */
async function resolvePackage(name: string, fromDir: string): Promise<string | undefined> {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (await exists(join(candidate, "package.json"))) return realpath(candidate);
    if (dirname(dir) === dir) return undefined;
  }
}

/**
 * Copies `name` (resolved from `fromDir`) and its dependencies into the
 * staged tree: at the top level when that name is free or holds the same
 * version, otherwise nested under the package that needs it.
 */
async function stagePackage(name: string, fromDir: string, intoModules: string, placed: Map<string, string>): Promise<void> {
  const source = await resolvePackage(name, fromDir);
  if (!source) return;
  const { version, dependencies = {}, optionalDependencies = {} } = await manifestOf(source);
  const topLevel = placed.get(name);
  if (topLevel === version) return;
  const target = topLevel === undefined ? join(stage, "node_modules", name) : join(intoModules, name);
  if (topLevel === undefined) placed.set(name, version);
  else if (await exists(target)) return;
  // Its own node_modules is skipped: the dependencies are staged one by one
  // below, each where Node will look for it.
  const ownModules = join(source, "node_modules");
  await cp(source, target, { recursive: true, dereference: true, filter: (path) => !path.startsWith(ownModules) });
  for (const dependency of Object.keys({ ...dependencies, ...optionalDependencies })) {
    await stagePackage(dependency, source, join(target, "node_modules"), placed);
  }
}

async function stageApp(): Promise<Manifest> {
  const desktop = await manifestOf(here);
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  await cp(join(here, "dist"), join(stage, "dist"), { recursive: true });
  const placed = new Map<string, string>();
  for (const name of RUNTIME_PACKAGES) await stagePackage(name, here, join(stage, "node_modules"), placed);
  const manifest = { name: "fx", productName: "fx", version: desktop.version, main: "dist/main/index.cjs" };
  await writeFile(join(stage, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`staged ${placed.size} runtime packages`);
  return { name: manifest.name, version: manifest.version };
}

async function electronVersion(): Promise<string> {
  const electronDir = await resolvePackage("electron", here);
  if (!electronDir) throw new Error("electron is not installed");
  return (await manifestOf(electronDir)).version;
}

await $`bun run --filter @fx/web build`.cwd(join(here, "..", ".."));
await $`bun build.ts`.cwd(here);
const app = await stageApp();
const paths = await packager({
  dir: stage,
  out: release,
  name: "fx",
  appVersion: app.version,
  electronVersion: await electronVersion(),
  appBundleId: "dev.notshekhar.fx",
  asar: false,
  prune: false,
  overwrite: true,
});
console.log(`packaged:\n  ${paths.join("\n  ")}`);
