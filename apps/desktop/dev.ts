/**
 * Starts the built app for development (`bun run dev`).
 *
 * On macOS oren runs as a copy of Electron.app that is oren: its own bundle id
 * (`dev.notshekhar.oren.dev`, so it never borrows the installed oren's
 * notification settings), oren's icon, and a whole-bundle ad-hoc signature —
 * the npm Electron.app has only its executable signed. And it is started by
 * LaunchServices (`open`), not exec'd. MEASURED on macOS 27: the same signed
 * copy exec'd from a shell gets "Notifications are not allowed for this
 * application"; started with `open` it posts, and a click comes back. Without
 * this, notifications never show in development.
 *
 * Elsewhere it is plain `electron .`.
 */
import { $ } from "bun";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const devDir = join(here, ".dev");
const DEV_NAME = "oren-dev";
const devApp = join(devDir, `${DEV_NAME}.app`);
const icon = join(here, "..", "..", "branding", "oren.icns");
/** What the dev copy was made from (`madeFrom`). */
const stampFile = join(devDir, "made-from");
const DEV_BUNDLE_ID = "dev.notshekhar.oren.dev";

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

async function electronDir(): Promise<string> {
  return dirname(Bun.resolveSync("electron/package.json", here));
}

/** Everything the dev copy bakes in: Electron, the icon, and this file's names and ids. */
async function madeFrom(electron: string): Promise<string> {
  const { version } = JSON.parse(await readFile(join(electron, "package.json"), "utf8")) as { version: string };
  const contents = await Promise.all([icon, fileURLToPath(import.meta.url)].map((path) => readFile(path)));
  return [version, ...contents.map((bytes) => Bun.hash(bytes).toString(16))].join(" ");
}

/** Rebuilds the dev copy only when something it is made from changed. */
async function ensureDevApp(): Promise<void> {
  const electron = await electronDir();
  const wanted = await madeFrom(electron);
  const built = await readFile(stampFile, "utf8").catch(() => "");
  if (built === wanted && (await exists(devApp))) return;
  console.log(`▶ preparing ${devApp}`);
  await $`rm -rf ${devApp}`.quiet();
  await $`mkdir -p ${devDir}`.quiet();
  await $`ditto ${join(electron, "dist", "Electron.app")} ${devApp}`;
  const plist = join(devApp, "Contents", "Info.plist");
  await $`plutil -replace CFBundleIdentifier -string ${DEV_BUNDLE_ID} ${plist}`;
  // The Dock and Spotlight read one, the menu bar the other.
  await $`plutil -replace CFBundleDisplayName -string ${DEV_NAME} ${plist}`;
  await $`plutil -replace CFBundleName -string ${DEV_NAME} ${plist}`;
  await $`cp -f ${icon} ${join(devApp, "Contents", "Resources", "electron.icns")}`;
  await $`xattr -cr ${devApp}`;
  await $`codesign --force --deep --sign - ${devApp}`.quiet();
  await writeFile(stampFile, wanted);
}

/** The shell's environment, which `open` would otherwise not pass on. */
function envArgs(): string[] {
  return Object.entries(process.env).flatMap(([key, value]) =>
    value === undefined ? [] : ["--env", `${key}=${value}`],
  );
}

/** Quits the dev copy by its bundle id: `open` hands back no PID to kill. */
async function quitDevApp(): Promise<void> {
  await $`osascript -e ${`quit app id "${DEV_BUNDLE_ID}"`}`.quiet().nothrow();
}

/**
 * `open` gives the app no terminal, so its output goes to a log this
 * process follows until the app exits. Ctrl+C quits the app too.
 */
async function runMac(): Promise<number> {
  await ensureDevApp();
  const log = join(await mkdtemp(join(tmpdir(), "oren-dev-")), "output.log");
  await writeFile(log, "");
  const follow = Bun.spawn(["tail", "-f", log], { stdout: "inherit", stderr: "inherit" });
  const onSignal = () => void quitDevApp();
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);
  const app = Bun.spawn(
    ["open", "-W", "-n", ...envArgs(), "--stdout", log, "--stderr", log, devApp, "--args", here],
    { stdout: "inherit", stderr: "inherit" },
  );
  const code = await app.exited;
  follow.kill();
  return code;
}

async function runElsewhere(): Promise<number> {
  const electron = Bun.spawn([join(here, "node_modules", ".bin", "electron"), here], {
    stdout: "inherit",
    stderr: "inherit",
    stdin: "inherit",
  });
  return electron.exited;
}

process.exit(process.platform === "darwin" ? await runMac() : await runElsewhere());
