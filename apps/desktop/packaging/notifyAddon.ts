/**
 * Compiles native/notify.mm — oren's macOS notifications — into a Node-API
 * addon. Node-API keeps it loading across Electron versions.
 */
import { dirname, join } from "node:path";

import { compileWithSdkFallback, desktopRoot, UNIVERSAL_ARCH } from "./macNative.js";

const source = join(desktopRoot, "native", "notify.mm");

function compileCommand(sdk: string, out: string): string[] {
  const headers = dirname(Bun.resolveSync("node-api-headers/include/node_api.h", desktopRoot));
  return [
    "clang++",
    ...["-isysroot", sdk, "-std=c++17", "-ObjC++", "-fobjc-arc", "-O2"],
    ...["-bundle", "-undefined", "dynamic_lookup"],
    ...UNIVERSAL_ARCH,
    "-mmacosx-version-min=12.0",
    ...["-I", headers, "-framework", "Foundation", "-framework", "UserNotifications"],
    ...["-o", out, source],
  ];
}

export async function compileNotifyAddon(out: string): Promise<void> {
  await compileWithSdkFallback("native/notify.mm", (sdk) => compileCommand(sdk, out));
}
