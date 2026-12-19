/**
 * Packages fx as a desktop app and archives it for a release.
 *
 *     bun package.ts                 # this machine
 *     bun package.ts linux-x64       # any other target, from any host
 *
 * build → fetch the target's agent binaries → stage → package → archive.
 * Output: release/fx-<platform>-<arch>/ and release/fx-<platform>-<arch>.{zip,tar.gz}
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
import { readManifest, resolvePackage, stageApp } from "./packaging/stage.js";
import { hostTarget, parseTarget, targetName, type Target } from "./packaging/target.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const release = join(here, "release");

/** The tag a release passes in wins over the workspace's version. */
async function appVersion(): Promise<string> {
  const fromRelease = process.env["FX_VERSION"]?.replace(/^v/, "");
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
  return join(repo, "branding", target.platform === "darwin" ? "fx.icns" : "icon-512.png");
}

async function build(): Promise<void> {
  await $`bun run --filter @fx/web build`.cwd(repo);
  await $`bun build.ts`.cwd(here);
}

async function packageFor(target: Target, version: string): Promise<string> {
  const staged = await stageApp(here, target, version);
  console.log(`staged ${staged.packageCount} runtime packages for ${targetName(target)}`);
  const [appDir] = await packager({
    dir: staged.dir,
    out: release,
    name: "fx",
    platform: target.platform,
    arch: target.arch,
    appVersion: version,
    electronVersion: await electronVersion(),
    appBundleId: "dev.notshekhar.fx",
    icon: iconFor(target),
    asar: false,
    prune: false,
    overwrite: true,
    quiet: true,
  });
  if (!appDir) throw new Error("the packager produced nothing");
  if (target.platform === "darwin") await signBundle(appDir);
  return appDir;
}

/**
 * Ad-hoc signs the whole bundle. The packager leaves only the executable
 * signed (`codesign -dv`: "Info.plist=not bound", "Sealed Resources=none"),
 * and macOS will not let an app it cannot identify ask to send
 * notifications. Extended attributes go first: codesign refuses a bundle
 * carrying them ("resource fork, Finder information, or similar detritus").
 */
async function signBundle(appDir: string): Promise<void> {
  const bundle = join(appDir, "fx.app");
  await $`xattr -cr ${bundle}`;
  await $`codesign --force --deep --sign - ${bundle}`.quiet();
}

const target = process.argv[2] ? parseTarget(process.argv[2]) : hostTarget();
const version = await appVersion();
console.log(`▶ fx ${version} for ${targetName(target)}`);
await build();
await fetchAgentBinaries(target);
const appDir = await packageFor(target, version);
const archive = await archiveApp(appDir, release, target);
console.log(`✓ ${archive} (${(Bun.file(archive).size / 1_000_000).toFixed(1)} MB)`);
