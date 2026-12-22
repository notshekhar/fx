/**
 * Drops Electron's translations of Chromium's own UI except English.
 *
 * oren's interface is English, and the strings these carry (spellcheck menu,
 * built-in dialogs) fall back to English without them. @electron/packager has
 * no language option, so they are removed from the packaged app. Measured
 * 2026-12-21: 46 MB of `.lproj` folders in the macOS framework.
 */
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";

import type { Target } from "./target.js";

const KEEP_MAC = new Set(["en.lproj", "Base.lproj"]);
const KEEP_LINUX = new Set(["en-US.pak"]);

export async function dropExtraLocales(appDir: string, target: Target): Promise<void> {
  if (target.platform === "darwin") {
    const resources = join(appDir, "oren.app", "Contents", "Frameworks", "Electron Framework.framework", "Versions", "A", "Resources");
    await removeAllBut(resources, (name) => name.endsWith(".lproj") && !KEEP_MAC.has(name));
  } else {
    await removeAllBut(join(appDir, "locales"), (name) => name.endsWith(".pak") && !KEEP_LINUX.has(name));
  }
}

async function removeAllBut(dir: string, drop: (name: string) => boolean): Promise<void> {
  const names = await readdir(dir).catch(() => [] as string[]);
  await Promise.all(names.filter(drop).map((name) => rm(join(dir, name), { recursive: true, force: true })));
}
