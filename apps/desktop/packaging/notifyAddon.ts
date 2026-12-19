/**
 * Compiles native/notify.mm — fx's macOS notifications — into a Node-API
 * addon. One universal file (arm64 + x86_64), so building either Mac target
 * on either Mac gives the right one, and Node-API keeps it loading across
 * Electron versions.
 *
 * The SDK is tried newest first, falling back to older ones: Command Line
 * Tools can ship an SDK newer than its own linker reads (MEASURED here:
 * MacOSX27.2.sdk's .tbd files fail with "unknown architecture arm64e.x1").
 */
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(here, "native", "notify.mm");

async function run(cmd: string[]): Promise<{ ok: boolean; output: string }> {
  const child = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { ok: code === 0, output: (stdout + stderr).trim() };
}

/** The default SDK first, then every installed one, newest first. */
async function sdks(): Promise<string[]> {
  const fallback = (await run(["xcrun", "--show-sdk-path"])).output;
  const folder = dirname(fallback);
  const named = (await readdir(folder).catch(() => [] as string[]))
    .filter((name) => /^MacOSX\d+(\.\d+)*\.sdk$/.test(name))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .map((name) => join(folder, name));
  return [fallback, ...named];
}

function compileCommand(sdk: string, out: string): string[] {
  const headers = dirname(Bun.resolveSync("node-api-headers/include/node_api.h", here));
  return [
    "clang++",
    ...["-isysroot", sdk, "-std=c++17", "-ObjC++", "-fobjc-arc", "-O2"],
    ...["-bundle", "-undefined", "dynamic_lookup"],
    ...["-arch", "arm64", "-arch", "x86_64", "-mmacosx-version-min=12.0"],
    ...["-I", headers, "-framework", "Foundation", "-framework", "UserNotifications"],
    ...["-o", out, source],
  ];
}

export async function compileNotifyAddon(out: string): Promise<void> {
  let lastError = "";
  for (const sdk of await sdks()) {
    const result = await run(compileCommand(sdk, out));
    if (result.ok) return;
    lastError = result.output;
  }
  throw new Error(`native/notify.mm did not compile:\n${lastError}`);
}
