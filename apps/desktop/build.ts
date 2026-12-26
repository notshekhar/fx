/**
 * Bundles the desktop shell.
 *
 * Electron's main and preload both run in CommonJS, so Bun's `cjs` format is
 * not optional here: an ESM preload silently fails to load and the renderer
 * comes up with no `window.loop` at all — a symptom that looks like a broken
 * transport rather than a broken build.
 *
 * The renderer is copied in rather than referenced, so `dist/` is the whole
 * app and the packager has one directory to package. The paths below are the
 * ones `src/main.ts` resolves against; they move together.
 *
 * The agents' ACP adapters are not bundled: they run as their own processes,
 * started from `node_modules` (src/agents/launch.ts).
 */
import { cp, mkdir, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { compileNodeAddon, type NodeAddon } from "@oren/packaging/nodeAddon";
import { hostTarget } from "@oren/packaging/target";
import { petAddons } from "pet-engine/desktop/addon";

import { compileSimInput } from "./packaging/simInput.js";
import { compileTailnet } from "./packaging/tailnet.js";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
const webDist = join(here, "..", "web", "dist");

/**
 * Resolved at runtime, never bundled. Electron resolves its own module;
 * bundling it produces a second, non-functional copy. `original-fs` exists
 * only inside Electron (src/installFs.ts). node-pty is a native addon and
 * cannot be bundled at all — the host `require`s it from the app's
 * `node_modules`, which packaging/nodePty.ts stages beside `dist/`.
 */
const EXTERNAL = ["electron", "original-fs", "node-pty"];

/** src/window/systemNotification.ts and pet-engine load these. */
const NODE_ADDONS: readonly NodeAddon[] = [
  { name: "notify", folder: join(here, "native"), frameworks: ["Foundation", "UserNotifications"] },
  ...petAddons(),
];

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** One CommonJS entry, built for Node, failing loudly. */
async function bundle(entry: string, outdir: string, naming: string): Promise<void> {
  const result = await Bun.build({
    entrypoints: [join(here, "src", entry)],
    outdir: join(dist, outdir),
    target: "node",
    format: "cjs",
    naming,
    external: EXTERNAL,
  });
  if (!result.success) throw new Error(`${entry} bundle failed:\n${result.logs.map(String).join("\n")}`);
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

await bundle("main.ts", "main", "[dir]/app.cjs");
// The entry Electron starts (`main` in package.json): it switches on Node's
// compile cache and only then requires `app.cjs` — see src/bootstrap.ts.
await bundle("bootstrap.ts", "main", "[dir]/index.cjs");
// The workspace host — git, terminals and the filesystem — is its own process,
// so its own entry: `utilityProcess.fork` takes a script path, and this is it.
await bundle("host.ts", "host", "[dir]/index.cjs");
await bundle("preload.ts", "preload", "[dir]/index.cjs");
// oren's MCP server as agents start it: a stdio bridge run by oren's own
// executable as Node, so it can't use anything Electron-only.
await bundle("mcp/bridge.ts", "mcp", "bridge.cjs");

// Holds a SQLite file open for the Database panel and agents, run the same way.
await bundle("databases/sqliteWorker.ts", "sqlite", "worker.cjs");

// Runs API collections' scripts, sandboxed, on a thread of its own.
await bundle("apis/scriptWorker.ts", "apis", "scriptWorker.cjs");

if (!(await exists(webDist))) {
  throw new Error(`apps/web is not built (${webDist} is missing). Run \`bun run --filter @oren/web build\` first.`);
}
await cp(webDist, join(dist, "renderer"), { recursive: true });

// macOS notifications and what a pet sees of the desktop. Darwin builds run
// on a Mac (@oren/packaging), so these compile wherever they are needed.
if (process.platform === "darwin") {
  await mkdir(join(dist, "native"), { recursive: true });
  await Promise.all(NODE_ADDONS.map((addon) => compileNodeAddon(addon, join(dist, "native"))));
  // iOS Simulator input for the Device panel (src/devices/iosInput.ts).
  await compileSimInput(join(dist, "native", "oren-siminput"));
}

// oren's own Tailscale (src/machines/tailnet.ts). Packaging replaces it with the target's.
await compileTailnet(join(dist, "native"), hostTarget());

// The window icon for Linux and Windows. macOS reads the bundle's .icns
// instead; on the other two an absent icon is the default Electron diamond.
const iconSource = join(here, "..", "..", "branding", "icon-512.png");
if (await exists(iconSource)) await cp(iconSource, join(dist, "icon.png"));

console.log("desktop bundle ready:");
console.log(`  main     ${join(dist, "main", "index.cjs")} -> app.cjs`);
console.log(`  host     ${join(dist, "host", "index.cjs")}`);
console.log(`  preload  ${join(dist, "preload", "index.cjs")}`);
console.log(`  renderer ${join(dist, "renderer")}`);
