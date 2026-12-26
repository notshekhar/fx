/**
 * Compiles one of oren's macOS sources, native/<name>.mm, into a Node-API
 * addon. Node-API keeps it loading across Electron versions.
 */
import { dirname, join } from "node:path";

import { compileWithSdkFallback, desktopRoot, UNIVERSAL_ARCH } from "./macNative.js";

export interface NodeAddon {
  readonly name: string;
  readonly frameworks: readonly string[];
}

/** src/window/systemNotification.ts and src/pet/desktop.ts load these. */
export const NODE_ADDONS: readonly NodeAddon[] = [
  { name: "notify", frameworks: ["Foundation", "UserNotifications"] },
  { name: "desktop", frameworks: ["Cocoa"] },
];

function compileCommand({ name, frameworks }: NodeAddon, sdk: string, out: string): string[] {
  const headers = dirname(Bun.resolveSync("node-api-headers/include/node_api.h", desktopRoot));
  return [
    "clang++",
    ...["-isysroot", sdk, "-std=c++17", "-ObjC++", "-fobjc-arc", "-O2"],
    ...["-bundle", "-undefined", "dynamic_lookup"],
    ...UNIVERSAL_ARCH,
    "-mmacosx-version-min=12.0",
    ...["-I", headers],
    ...frameworks.flatMap((framework) => ["-framework", framework]),
    ...["-o", out, join(desktopRoot, "native", `${name}.mm`)],
  ];
}

/** Writes `<folder>/<name>.node`. */
export async function compileNodeAddon(addon: NodeAddon, folder: string): Promise<void> {
  await compileWithSdkFallback(`native/${addon.name}.mm`, (sdk) => compileCommand(addon, sdk, join(folder, `${addon.name}.node`)));
}
