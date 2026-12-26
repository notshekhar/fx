/**
 * Packages oren as a desktop app and archives it for a release.
 *
 *     bun package.ts                 # this machine
 *     bun package.ts linux-x64       # any other target, from any host
 *
 * build → stage → package → archive.
 * Output: release/oren-<platform>-<arch>/ and release/oren-<platform>-<arch>.{zip,tar.gz}
 *
 * No asar: the adapters run as separate processes, on the user's `node`,
 * which cannot read inside an asar archive.
 */
import { $ } from "bun";
import { packager } from "@electron/packager";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { archiveApp } from "@oren/packaging/archive";
import { signBundle, signingIdentityFromEnv } from "@oren/packaging/codesign";
import { dropExtraLocales } from "@oren/packaging/locales";
import { hostTarget, parseTarget, targetName, type Target } from "@oren/packaging/target";

import { HEARING_INFO } from "pet-engine/desktop/addon";

import { readManifest, resolvePackage, stageApp } from "./packaging/stage.js";
import { compileTailnet } from "./packaging/tailnet.js";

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
    extendInfo: HEARING_INFO,
    icon: iconFor(target),
    asar: false,
    prune: false,
    overwrite: true,
    quiet: true,
  });
  if (!appDir) throw new Error("the packager produced nothing");
  // Before signing: the signature covers the bundle's files.
  await dropExtraLocales(appDir, target, "oren");
  if (target.platform === "darwin") await signBundle(join(appDir, "oren.app"), signingIdentityFromEnv(process.env));
  return appDir;
}

const target = process.argv[2] ? parseTarget(process.argv[2]) : hostTarget();
const version = await appVersion();
console.log(`▶ oren ${version} for ${targetName(target)}`);
await build(target);
const appDir = await packageFor(target, version);
const archive = await archiveApp(appDir, release, target, "oren");
console.log(`✓ ${archive} (${(Bun.file(archive).size / 1_000_000).toFixed(1)} MB)`);
