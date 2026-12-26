/**
 * Compiles a native source into a Node-API addon: <name>.mm on a Mac,
 * <name>.cpp on Windows, or <name>.zig on both (zigAddon.ts). Node-API keeps
 * it loading across Electron versions.
 * loadAddon.ts loads it.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { compileWithSdkFallback, UNIVERSAL_ARCH } from "./macNative.js";
import { compileZigAddon } from "./zigAddon.js";

export interface NodeAddon {
  readonly name: string;
  /** C++ when it does not say. */
  readonly language?: "c++" | "zig";
  /** The folder its sources are in. */
  readonly folder: string;
  /** What it uses of macOS. */
  readonly frameworks: readonly string[];
  /** What it uses of Windows. Without them it is for a Mac only. */
  readonly libraries?: readonly string[];
}

const headersFolder = (): string => dirname(Bun.resolveSync("node-api-headers/include/node_api.h", import.meta.dir));

function macCommand({ name, folder, frameworks }: NodeAddon, sdk: string, out: string): string[] {
  return [
    "clang++",
    ...["-isysroot", sdk, "-std=c++17", "-ObjC++", "-fobjc-arc", "-O2"],
    ...["-bundle", "-undefined", "dynamic_lookup"],
    ...UNIVERSAL_ARCH,
    "-mmacosx-version-min=12.0",
    ...["-I", headersFolder()],
    ...frameworks.flatMap((framework) => ["-framework", framework]),
    ...["-o", out, join(folder, `${name}.mm`)],
  ];
}

async function run(command: readonly string[]): Promise<void> {
  const code = await Bun.spawn([...command], { stdout: "inherit", stderr: "inherit" }).exited;
  if (code !== 0) throw new Error(`${command[0]} exited ${code}`);
}

/**
 * LLVM's clang finds Visual Studio's libraries by itself. Windows links nothing
 * by name alone, so Node-API's names are made a library first; they are looked
 * up in whichever app loads the addon (the hook in the .cpp).
 */
async function compileForWindows({ name, folder, libraries = [] }: NodeAddon, out: string): Promise<void> {
  const scratch = await mkdtemp(join(tmpdir(), "node-addon-"));
  try {
    const nodeApi = join(scratch, "node_api.lib");
    await run(["llvm-lib", `/def:${join(headersFolder(), "..", "def", "node_api.def")}`, `/out:${nodeApi}`, "/machine:x64"]);
    await run([
      "clang++",
      ...["-std=c++17", "-O2", "-shared", "-I", headersFolder()],
      ...["-o", out, join(folder, `${name}.cpp`), nodeApi],
      ...[...libraries, "delayimp"].map((library) => `-l${library}`),
      // Nobody links against an addon, so no library of it is left beside it.
      "-Wl,/DELAYLOAD:node.exe,/NOIMPLIB,/NOEXP",
    ]);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** Writes `<outdir>/<name>.node`. */
export async function compileNodeAddon(addon: NodeAddon, outdir: string): Promise<void> {
  const out = join(outdir, `${addon.name}.node`);
  if (addon.language === "zig") return compileZigAddon(addon, out);
  if (process.platform === "win32") return compileForWindows(addon, out);
  await compileWithSdkFallback(`${addon.name}.mm`, (sdk) => macCommand(addon, sdk, out));
}
