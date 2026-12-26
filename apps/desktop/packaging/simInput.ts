/**
 * Compiles native/siminput.m — touches, buttons and keys for the iOS
 * Simulator (src/devices/iosInput.ts) — into a plain executable. It dlopens
 * Xcode's private frameworks at run time, so building it needs no Xcode.
 */
import { join } from "node:path";

import { compileWithSdkFallback, UNIVERSAL_ARCH } from "@oren/packaging/macNative";

import { desktopRoot } from "./root.js";

const source = join(desktopRoot, "native", "siminput.m");

export async function compileSimInput(out: string): Promise<void> {
  await compileWithSdkFallback("native/siminput.m", (sdk) => [
    "clang",
    ...["-isysroot", sdk, "-fobjc-arc", "-O2", ...UNIVERSAL_ARCH, "-mmacosx-version-min=12.0"],
    ...["-framework", "Foundation", "-framework", "AppKit"],
    ...["-o", out, source],
  ]);
}
