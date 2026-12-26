/**
 * Compiles <name>.zig into a Node-API addon. Zig brings all it needs for
 * Windows; for a Mac it needs Apple's SDK. It looks Node-API up in whichever app
 * loads it, so nothing of Node is linked.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compileWithSdkFallback } from "./macNative.js";
import type { NodeAddon } from "./nodeAddon.js";

/** The language still changes from one version to the next. The workflows install this one. */
const ZIG = "0.17.1";
const MAC_CPUS = ["aarch64", "x86_64"] as const;

async function run(command: readonly string[]): Promise<void> {
  const code = await Bun.spawn([...command], { stdout: "inherit", stderr: "inherit" }).exited;
  if (code !== 0) throw new Error(`${command[0]} exited ${code}`);
}

function checkZig(): void {
  const version = Bun.which("zig") ? Bun.spawnSync(["zig", "version"]).stdout.toString().trim() : "none";
  if (version !== ZIG) throw new Error(`This needs Zig ${ZIG} (https://ziglang.org/download), and there is ${version}`);
}

const command = ({ name, folder }: NodeAddon, scratch: string, target: string, out: string): string[] => [
  ...["zig", "build-lib", "-dynamic", "-O", "ReleaseFast", "-fstrip", "-target", target],
  // Or it leaves its cache beside the sources.
  ...["--cache-dir", join(scratch, "cache"), `-femit-bin=${out}`, join(folder, `${name}.zig`)],
];

const macOptions = ({ frameworks }: NodeAddon, sdk: string): string[] => [
  ...["-lc", "-lobjc", `-F${sdk}/System/Library/Frameworks`, `-L${sdk}/usr/lib`],
  ...frameworks.flatMap((framework) => ["-framework", framework]),
];

/** One for each kind of Mac, and then both in one file. */
async function compileForMac(addon: NodeAddon, scratch: string, out: string): Promise<void> {
  const each = MAC_CPUS.map((cpu) => ({ cpu, file: join(scratch, `${cpu}.node`) }));
  await Promise.all(each.map(({ cpu, file }) => compileWithSdkFallback(`${addon.name}.zig`, (sdk) => [...command(addon, scratch, `${cpu}-macos.12.0`, file), ...macOptions(addon, sdk)])));
  await run(["lipo", "-create", "-output", out, ...each.map(({ file }) => file)]);
}

/** Writes `out`. */
export async function compileZigAddon(addon: NodeAddon, out: string): Promise<void> {
  checkZig();
  const scratch = await mkdtemp(join(tmpdir(), "zig-addon-"));
  try {
    if (process.platform !== "win32") return await compileForMac(addon, scratch, out);
    const file = join(scratch, `${addon.name}.node`);
    await run(command(addon, scratch, "x86_64-windows-gnu", file));
    // Alone: beside it Zig leaves a library to link against it, which nobody does.
    await Bun.write(out, Bun.file(file));
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
