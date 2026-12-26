/**
 * Replacing the installed app with a downloaded one: where the install lives,
 * unpacking the archive beside it, and swapping the two directories.
 *
 * Written against injected `run` and real paths only, because replacing the
 * directory the running program lives in is only trustworthy if a test can
 * drive it against a fake install tree. Nothing here touches Electron.
 */
import { chmod, mkdir, mkdtemp, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

// Every operation on an install tree goes through here — see installFs.ts.
import { existsSync, readdir, rename, rm } from "./installFs";

/** oren ships for macOS and Linux only. */
export type Platform = "darwin" | "linux";

export type Run = (command: string, args: readonly string[]) => Promise<void>;

/**
 * Where the installed application actually lives, and what has to be replaced.
 *
 * `bundle` is macOS: the unit is `oren.app`, a directory, and `execPath` points
 * three levels inside it (`oren.app/Contents/MacOS/oren`). `directory` is Linux,
 * where the unit is the folder holding the executable. Getting this wrong
 * would replace the wrong directory, so it is derived rather than guessed and
 * it refuses anything that does not look like an install.
 */
export interface InstallLayout {
  readonly kind: "bundle" | "directory";
  /** The directory that gets replaced wholesale. */
  readonly root: string;
  /** Where the old copy is moved aside to, so a failure can be undone. */
  readonly backup: string;
}

export function resolveInstallLayout(execPath: string, platform: Platform): InstallLayout {
  if (platform === "darwin") {
    // .../oren.app/Contents/MacOS/oren  ->  .../oren.app
    const root = resolve(dirname(execPath), "..", "..");
    if (!root.endsWith(".app")) throw new Error(`not an app bundle: ${execPath}`);
    return { kind: "bundle", root, backup: `${root}.old` };
  }
  const root = dirname(execPath);
  return { kind: "directory", root, backup: `${root}.old` };
}

/**
 * A scratch directory for one update, hidden beside the install.
 *
 * Beside it, not under the OS temp dir: the swap is a `rename`, and a rename
 * cannot cross filesystems — on many Linux systems /tmp is its own tmpfs, so
 * a copy staged there could never be moved into ~/.local/share.
 */
export async function makeWorkDir(layout: InstallLayout): Promise<string> {
  return mkdtemp(join(dirname(layout.root), `.${basename(layout.root)}-update-`));
}

/**
 * Unpack the archive and return the directory that should replace the install.
 *
 * The archives are not shaped alike (packages/packaging/src/archive.ts): macOS is
 * `ditto --keepParent`, so the zip holds `oren.app` itself, while Linux archives
 * the *contents* of the app directory. So macOS descends one level and Linux
 * does not.
 */
export async function extractRelease(input: {
  readonly archivePath: string;
  readonly platform: Platform;
  readonly workDir: string;
  readonly run: Run;
}): Promise<string> {
  const out = join(input.workDir, "unpacked");
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });

  if (input.platform === "linux") {
    await input.run("tar", ["-xzf", input.archivePath, "-C", out]);
    return out;
  }
  // ditto, not unzip: it preserves the symlinks and extended attributes inside
  // a .app, and a bundle unpacked with plain unzip will not launch.
  await input.run("ditto", ["-xk", input.archivePath, out]);
  const app = (await readdir(out)).find((entry) => entry.endsWith(".app"));
  if (!app) throw new Error("archive did not contain a .app bundle");
  return join(out, app);
}

/**
 * Make the new launcher executable again. A tar.gz preserves the bit, but a
 * zip written elsewhere may not, and a launcher without `+x` cannot start.
 */
export async function ensureExecutable(root: string, platform: Platform): Promise<void> {
  const launcher = platform === "darwin" ? join(root, "Contents", "MacOS", "oren") : join(root, "oren");
  if (!existsSync(launcher)) return;
  await chmod(launcher, 0o755).catch(() => undefined);
}

/**
 * Clear the quarantine flag macOS puts on anything downloaded.
 *
 * These builds are not notarized, so without this the replaced app is refused
 * at launch as "damaged" — the same reason install.sh does it. Failure is
 * non-fatal: an app that was never quarantined has nothing to clear.
 */
export async function clearQuarantine(root: string, run: Run): Promise<void> {
  await run("xattr", ["-dr", "com.apple.quarantine", root]).catch(() => undefined);
}

const SETUID = 0o4000;
const SANDBOX_HELPER = "chrome-sandbox";

/**
 * Carry Linux's sandbox helper over to the new copy.
 *
 * Electron aborts at start unless `chrome-sandbox` is setuid root (where the
 * kernel refuses unprivileged user namespaces), and install.sh made it so
 * with sudo — which an unattended update cannot do. A rename keeps owner and
 * mode, so the installed helper moves into the staged copy in place of the
 * new, unprivileged one. The helper's protocol has been stable across
 * Electron versions for years; an old one serves a new Electron.
 */
export async function keepSandboxHelper(layout: InstallLayout, stagedRoot: string): Promise<void> {
  const installed = join(layout.root, SANDBOX_HELPER);
  const info = await stat(installed).catch(() => null);
  if (!info || info.uid !== 0 || (info.mode & SETUID) === 0) return;
  await rename(installed, join(stagedRoot, SANDBOX_HELPER));
}

/**
 * Delete a tree, retrying the errors that mean "busy right now".
 *
 * `fs.rm` documents `maxRetries` for exactly EBUSY/EMFILE/ENFILE/ENOTEMPTY/
 * EPERM, and a backup bundle hits them: the app is still running out of it,
 * and macOS is often indexing it at the same moment.
 */
async function removeTree(target: string): Promise<void> {
  await rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
}

/**
 * A backup path this swap can have to itself.
 *
 * The final cleanup is best-effort (the app is still running out of the
 * backup when it runs), so a leftover `oren.app.old` is normal. If it will not
 * delete, the swap moves aside to a fresh name rather than refusing every
 * later update on a stuck directory.
 */
async function freeBackupPath(preferred: string): Promise<string> {
  if (!existsSync(preferred)) return preferred;
  try {
    await removeTree(preferred);
    if (!existsSync(preferred)) return preferred;
  } catch {
    // Falls through to a unique name.
  }
  for (let n = 2; n < 100; n++) {
    const candidate = `${preferred}-${n}`;
    if (!existsSync(candidate)) return candidate;
  }
  // A hundred stuck backups is a different bug; say so rather than loop.
  throw new Error(`could not find a free backup path beside ${preferred}`);
}

/** Best-effort tidy of backups an earlier update could not remove. */
async function sweepStaleBackups(preferred: string): Promise<void> {
  for (let n = 2; n < 100; n++) {
    const candidate = `${preferred}-${n}`;
    if (!existsSync(candidate)) break;
    await removeTree(candidate).catch(() => undefined);
  }
}

/**
 * Swap the staged copy into place, keeping the old one until it is proven.
 *
 * Two renames rather than a delete-then-move: a rename within a filesystem is
 * atomic, so there is no moment where the install directory is half-written.
 * If the second one fails the first is undone. macOS and Linux allow this
 * while running — the process holds its inodes, and the files it still needs
 * stay alive under the backup name.
 */
export async function swapInstall(input: {
  readonly layout: InstallLayout;
  readonly stagedRoot: string;
}): Promise<void> {
  const { layout, stagedRoot } = input;
  if (!existsSync(stagedRoot)) throw new Error(`nothing staged at ${stagedRoot}`);

  const backup = await freeBackupPath(layout.backup);
  await rename(layout.root, backup);
  try {
    await rename(stagedRoot, layout.root);
  } catch (error) {
    // Put the working copy back before giving up.
    await rename(backup, layout.root).catch(() => undefined);
    throw error;
  }
  // Best-effort: the app is still running out of this, so on macOS it usually
  // cannot go until the relaunch. The next update will sweep it.
  await removeTree(backup).catch(() => undefined);
  await sweepStaleBackups(layout.backup).catch(() => undefined);
}
