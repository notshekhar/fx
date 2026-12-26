/**
 * node-pty in the staged app.
 *
 * A native addon cannot be bundled, so it ships as a real package that the
 * workspace host `require`s from `node_modules`. Its loader picks a binding
 * from `prebuilds/<platform>-<arch>/` at runtime, and upstream publishes one
 * for every target oren releases — which is what keeps cross-packaging working:
 * the binding is chosen by the TARGET, never by the machine doing the build.
 *
 * Only what the loader reads at runtime is copied. The package also carries
 * every other target's prebuilds, Windows' ConPTY, its C++ sources and the
 * build scripts; none of it runs, and the other targets' binaries alone are
 * ~25 MB.
 */
import { existsSync } from "node:fs";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { targetName, type Target } from "@oren/packaging/target";

/** The package's runtime files, beside the target's own prebuild. */
const RUNTIME_ENTRIES = ["package.json", "LICENSE", "lib"];

/**
 * The binding, plus — on macOS — the helper node-pty execs to start a shell
 * (lib/unixTerminal.js looks for it beside `pty.node`). Linux forks directly
 * and ships no helper.
 */
function requiredBinaries(target: Target): string[] {
  return target.platform === "darwin" ? ["pty.node", "spawn-helper"] : ["pty.node"];
}

/** `prebuilds/<platform>-<arch>`, relative to the package. */
function prebuildDir(target: Target): string {
  return join("prebuilds", targetName(target));
}

/**
 * Refuses a target with no binding. Packaging would otherwise succeed and the
 * terminal would fail the first time someone opened it, on a machine we can't
 * see.
 */
function requirePrebuild(source: string, target: Target): void {
  const dir = join(source, prebuildDir(target));
  for (const binary of requiredBinaries(target)) {
    if (existsSync(join(dir, binary))) continue;
    throw new Error(
      `node-pty has no ${targetName(target)} prebuild (${join(dir, binary)} is missing) — ` +
        "the terminal could never start a shell. Pin a node-pty that publishes one for this target.",
    );
  }
}

/**
 * Copies node-pty from `source` (the installed package) to `destination`,
 * keeping only `target`'s prebuild. `cp` keeps file modes, so `spawn-helper`
 * stays executable.
 */
export async function stageNodePty(source: string, destination: string, target: Target): Promise<void> {
  requirePrebuild(source, target);
  for (const entry of [...RUNTIME_ENTRIES, prebuildDir(target)]) {
    const from = join(source, entry);
    if (existsSync(from)) await cp(from, join(destination, entry), { recursive: true, dereference: true });
  }
}
