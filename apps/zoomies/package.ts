/**
 * Packages Zoomies as a desktop app and archives it.
 *
 *     bun package.ts                 # this machine
 *     bun package.ts darwin-x64      # another Mac
 *
 * Output: release/zoomies-darwin-<arch>.zip, or release/Zoomies-Setup.exe on Windows.
 */
import { $ } from "bun";
import { packager } from "@electron/packager";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { archiveApp } from "@oren/packaging/archive";
import { signBundle, signingIdentityFromEnv } from "@oren/packaging/codesign";
import { dropExtraLocales } from "@oren/packaging/locales";
import { hostTarget, parseTarget, type Target } from "@oren/packaging/target";
import { makeWindowsInstaller } from "@oren/packaging/windowsInstaller";

import { HEARING_INFO } from "pet-engine/desktop/addon";

import manifest from "./package.json" with { type: "json" };

const here = import.meta.dir;
const release = join(here, "release");
const stage = join(here, "stage");
const { productName, version, main, dependencies } = manifest;
const slug = productName.toLowerCase();
const DESCRIPTION = "A small animal that lives on your screen";

const TARGETS = ["darwin-arm64", "darwin-x64", "win32-x64"];

/** Everything is bundled into dist/, so the app is that and a package.json. */
async function stageApp(): Promise<void> {
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  await cp(join(here, "dist"), join(stage, "dist"), { recursive: true });
  await writeFile(join(stage, "package.json"), JSON.stringify({ name: slug, productName, version, main, description: DESCRIPTION, author: "notshekhar" }));
}

async function packageFor(target: Target): Promise<string> {
  const [appDir] = await packager({
    dir: stage,
    out: release,
    name: productName,
    platform: target.platform,
    arch: target.arch,
    appVersion: version,
    electronVersion: dependencies.electron,
    appBundleId: `dev.notshekhar.${slug}`,
    icon: join(here, "assets", target.platform === "darwin" ? "icon.icns" : "icon.ico"),
    // What Windows says about the program.
    win32metadata: { CompanyName: "notshekhar", FileDescription: productName, ProductName: productName },
    // It lives in the menu bar: no Dock icon, not even while it starts.
    extendInfo: { LSUIElement: true, ...HEARING_INFO },
    prune: false,
    overwrite: true,
    quiet: true,
  });
  if (!appDir) throw new Error("the packager produced nothing");
  // Before signing: the signature covers the bundle's files.
  await dropExtraLocales(appDir, target, productName);
  if (target.platform === "darwin") await signBundle(join(appDir, `${productName}.app`), signingIdentityFromEnv(process.env));
  return appDir;
}

async function archive(appDir: string, target: Target): Promise<string> {
  if (target.platform !== "win32") return archiveApp(appDir, release, target, slug);
  return makeWindowsInstaller({ script: join(here, "installer.iss"), version, appDir, outDir: release, name: `${productName}-Setup` });
}

const target = process.argv[2] ? parseTarget(process.argv[2], TARGETS) : hostTarget(TARGETS);
if ((target.platform === "win32") !== (process.platform === "win32")) throw new Error("Windows builds are made on Windows, and Mac builds on a Mac");
await $`bun build.ts`.cwd(here);
await stageApp();
const made = await archive(await packageFor(target), target);
console.log(`✓ ${made} (${(Bun.file(made).size / 1_000_000).toFixed(1)} MB)`);
