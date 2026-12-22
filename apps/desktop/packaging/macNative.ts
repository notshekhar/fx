/**
 * Compiling oren's macOS-native sources (native/*.m, *.mm) at build time.
 *
 * The SDK is tried newest first, falling back to older ones: Command Line
 * Tools can ship an SDK newer than its own linker reads (MEASURED here:
 * MacOSX27.2.sdk's .tbd files fail with "unknown architecture arm64e.x1").
 * Every output is universal (arm64 + x86_64), so building either Mac target
 * on either Mac gives the right one.
 */
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** apps/desktop */
export const desktopRoot = dirname(dirname(fileURLToPath(import.meta.url)));

export const UNIVERSAL_ARCH = ["-arch", "arm64", "-arch", "x86_64"];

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

/** Runs `command(sdk)` against each SDK until one compiles; throws with the last error. */
export async function compileWithSdkFallback(label: string, command: (sdk: string) => string[]): Promise<void> {
  let lastError = "";
  for (const sdk of await sdks()) {
    const result = await run(command(sdk));
    if (result.ok) return;
    lastError = result.output;
  }
  throw new Error(`${label} did not compile:\n${lastError}`);
}
