/** Bundles Zoomies into dist/: Electron's main process and preload (CommonJS, as Electron needs them), the two pages, and what the pet sees and hears of the computer. */
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { compileNodeAddon } from "@oren/packaging/nodeAddon";
import { petAddons } from "pet-engine/desktop/addon";

const here = import.meta.dir;
const dist = join(here, "dist");

async function bundle(options: Parameters<typeof Bun.build>[0]): Promise<void> {
  const result = await Bun.build(options);
  if (!result.success) throw new Error(`the bundle failed:\n${result.logs.map(String).join("\n")}`);
}

const bundleForElectron = (entry: string, folder: string): Promise<void> =>
  bundle({ entrypoints: [join(here, "src", entry)], outdir: join(dist, folder), target: "node", format: "cjs", naming: "index.cjs", external: ["electron"] });

await rm(dist, { recursive: true, force: true });
await mkdir(join(dist, "native"), { recursive: true });
await Promise.all([
  bundleForElectron("main.ts", "main"),
  bundleForElectron("preload.ts", "preload"),
  bundle({ entrypoints: ["pet.html", "settings.html"].map((page) => join(here, "src", "pages", page)), outdir: join(dist, "pages"), target: "browser", minify: true, publicPath: "./" }),
  cp(join(here, "assets"), join(dist, "assets"), { recursive: true }),
  // Each system's build runs on that system, so it compiles wherever it is needed.
  ...petAddons().map((addon) => compileNodeAddon(addon, join(dist, "native"))),
]);
