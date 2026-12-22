/**
 * The main process's entry: take over what fx left (moveFromFx.ts), turn on
 * Node's compile cache, then load the app.
 *
 * The app bundle is ~7.6MB — loop's core runs in this process — and V8 spent
 * ~75ms of every launch compiling it before a window could exist. MEASURED:
 * with the cache warm, loading it went from 90–110ms to 45–60ms. The cache has
 * to be on BEFORE the bundle is required, which is why this is a separate,
 * tiny entry rather than a line at the top of main.ts: by the time any code in
 * a module runs, that module has already been compiled.
 *
 * Under userData, so it is per profile and survives updates; Node keys entries
 * by content, so a new build simply misses and rewrites them.
 */
import { app, dialog } from "electron";
import { enableCompileCache } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";

import { moveHome, moveProfile } from "./moveFromFx.js";

/** Before anything reads a file: what fx kept is oren's now. */
function takeOverFromFx(): void {
  // A home or profile of its own (tests, a second profile) is not fx's.
  if (process.env["OREN_HOME"] || app.commandLine.hasSwitch("user-data-dir")) return;
  moveHome({ from: join(homedir(), ".fx"), to: join(homedir(), ".oren") });
  // Named after the app: "oren" installed, "@oren/desktop" from source.
  moveProfile(join(app.getPath("appData"), app.getName().replace("oren", "fx")), app.getPath("userData"));
}

try {
  takeOverFromFx();
} catch (error) {
  dialog.showErrorBox("oren can't start yet", error instanceof Error ? error.message : String(error));
  app.exit(1);
  // `exit` returns before the process ends, and the app must not open an empty home.
  process.exit(1);
}

enableCompileCache?.(join(app.getPath("userData"), "compile-cache"));

// A runtime require of a computed path, not an import: the app must load after
// the cache is on, so it cannot be bundled into this file. From the app root,
// as main.ts resolves its own files — Bun rewrites `__dirname` in CommonJS
// output to the source directory.
require(join(app.getAppPath(), "dist", "main", "app.cjs"));
