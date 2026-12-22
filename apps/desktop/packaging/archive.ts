/**
 * The single file a release ships per target, and what install-desktop.sh
 * downloads: `oren-<platform>-<arch>.zip` for macOS, `.tar.gz` for Linux.
 */
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { targetName, type Target } from "./target.js";

async function run(command: string, args: readonly string[], cwd = process.cwd()): Promise<void> {
  const proc = Bun.spawn([command, ...args], { cwd, stdout: "inherit", stderr: "inherit" });
  const code = await proc.exited;
  if (code !== 0) throw new Error(`${command} exited ${code}`);
}

/**
 * A .app bundle is full of framework symlinks, and a zip that flattens them
 * gives a bundle that will not launch. `ditto` keeps them (and extended
 * attributes) on a Mac; elsewhere `zip -y` stores the links as links.
 */
async function zipApp(appDir: string, archive: string): Promise<void> {
  const app = (await readdir(appDir)).find((entry) => entry.endsWith(".app"));
  if (!app) throw new Error(`no .app bundle in ${appDir}`);
  if (process.platform === "darwin") {
    await run("ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", join(appDir, app), archive]);
  } else {
    await run("zip", ["-r", "-y", "-q", archive, app], appDir);
  }
}

/** Archives the packager's output directory; returns the archive's path. */
export async function archiveApp(appDir: string, releaseDir: string, target: Target): Promise<string> {
  const base = join(releaseDir, `oren-${targetName(target)}`);
  const archive = target.platform === "darwin" ? `${base}.zip` : `${base}.tar.gz`;
  await rm(archive, { force: true });
  if (target.platform === "darwin") await zipApp(appDir, archive);
  else await run("tar", ["-czf", archive, "-C", appDir, "."]);
  return archive;
}
