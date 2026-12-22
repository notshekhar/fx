/**
 * Packages oren as a desktop app and archives it for a release.
 *
 *     bun package.ts                 # this machine
 *     bun package.ts linux-x64       # any other target, from any host
 *
 * build → fetch the target's agent binaries → stage → package → archive.
 * Output: release/oren-<platform>-<arch>/ and release/oren-<platform>-<arch>.{zip,tar.gz}
 *
 * No asar: the adapters run as separate processes, on the user's `node`,
 * which cannot read inside an asar archive — and Claude's adapter starts a
 * native `claude` binary that must be a real file to execute.
 */
import { $ } from "bun";
import { packager } from "@electron/packager";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { archiveApp } from "./packaging/archive.js";
import { signBundle, signingIdentityFromEnv } from "./packaging/codesign.js";
import { dropExtraLocales } from "./packaging/locales.js";
import { readManifest, resolvePackage, stageApp } from "./packaging/stage.js";
import { compileTailnet } from "./packaging/tailnet.js";
import { hostTarget, parseTarget, targetName, type Target } from "./packaging/target.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const release = join(here, "release");

/** The tag a release passes in wins over the workspace's version. */
async function appVersion(): Promise<string> {
  const fromRelease = process.env["OREN_VERSION"]?.replace(/^v/, "");
  return fromRelease || (await readManifest(here)).version;
}

async function electronVersion(): Promise<string> {
  const electronDir = await resolvePackage("electron", here);
  if (!electronDir) throw new Error("electron is not installed");
  return (await readManifest(electronDir)).version;
}

/**
 * Adds the target's agent binaries to node_modules, at the lockfile's exact
 * versions. The host's stay installed beside them, so local runs keep working.
 */
async function fetchAgentBinaries(target: Target): Promise<void> {
  await $`bun install --frozen-lockfile --os=${target.platform} --cpu=${target.arch}`.cwd(repo);
}

/** The packager wants a platform-native icon and silently uses Electron's when handed the wrong one. */
function iconFor(target: Target): string {
  return join(repo, "branding", target.platform === "darwin" ? "oren.icns" : "icon-512.png");
}

async function build(target: Target): Promise<void> {
  await $`bun run --filter @oren/web build`.cwd(repo);
  await $`bun build.ts`.cwd(here);
  // build.ts makes the host's, to run oren from source.
  await compileTailnet(join(here, "dist", "native"), target);
}

async function packageFor(target: Target, version: string): Promise<string> {
  const staged = await stageApp(here, target, version);
  console.log(`staged ${staged.packageCount} runtime packages for ${targetName(target)}`);
  const [appDir] = await packager({
    dir: staged.dir,
    out: release,
    name: "oren",
    platform: target.platform,
    arch: target.arch,
    appVersion: version,
    electronVersion: await electronVersion(),
    appBundleId: "dev.notshekhar.oren",
    icon: iconFor(target),
    asar: false,
    prune: false,
    overwrite: true,
    quiet: true,
  });
  if (!appDir) throw new Error("the packager produced nothing");
  // Before signing: the signature covers the bundle's files.
  await dropExtraLocales(appDir, target);
  if (target.platform === "darwin") await signBundle(join(appDir, "oren.app"), signingIdentityFromEnv(process.env));
  return appDir;
}

const target = process.argv[2] ? parseTarget(process.argv[2]) : hostTarget();
const version = await appVersion();
console.log(`▶ oren ${version} for ${targetName(target)}`);
await build(target);
await fetchAgentBinaries(target);
const appDir = await packageFor(target, version);
const archive = await archiveApp(appDir, release, target);
console.log(`✓ ${archive} (${(Bun.file(archive).size / 1_000_000).toFixed(1)} MB)`);
