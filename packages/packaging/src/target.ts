/**
 * The platform a package is built for, and whether an npm package belongs on it.
 *
 * The platform-specific code oren ships is the agents' native binaries, which
 * npm publishes per platform, and node-pty, whose package carries a prebuilt
 * binding for every target (packaging/nodePty.ts keeps the target's). So
 * every target packages from any host: Bun fetches the target's binaries from
 * the lockfile and the packager downloads the target's Electron.
 */

export interface Target {
  readonly platform: "darwin" | "linux" | "win32";
  readonly arch: "arm64" | "x64";
}

/** What a release of oren ships. Windows is left out: agents launch through a login shell. */
export const RELEASE_TARGETS: readonly string[] = ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"];

/** `targets`: what the app is built for, each as `<platform>-<arch>`. */
export function parseTarget(name: string, targets = RELEASE_TARGETS): Target {
  if (!targets.includes(name)) throw new Error(`unsupported target "${name}" — use one of ${targets.join(", ")}`);
  const [platform, arch] = name.split("-") as [Target["platform"], Target["arch"]];
  return { platform, arch };
}

export function hostTarget(targets = RELEASE_TARGETS): Target {
  return parseTarget(`${process.platform}-${process.arch}`, targets);
}

export function targetName(target: Target): string {
  return `${target.platform}-${target.arch}`;
}

/** The fields npm uses to mark a package as one platform's. */
export interface PlatformFields {
  readonly os?: readonly string[];
  readonly cpu?: readonly string[];
  readonly libc?: readonly string[] | null;
}

function allows(list: readonly string[] | undefined, value: string): boolean {
  if (!list || list.length === 0) return true;
  if (list.includes(`!${value}`)) return false;
  return list.some((entry) => !entry.startsWith("!")) ? list.includes(value) : true;
}

/**
 * Whether a package runs on `target`. A Linux build skips musl-only packages:
 * the agents pick their binary by libc at runtime, desktop Linux is glibc, and
 * each musl copy of an agent binary adds ~200 MB to the archive.
 */
export function runsOn(fields: PlatformFields, target: Target): boolean {
  if (!allows(fields.os, target.platform) || !allows(fields.cpu, target.arch)) return false;
  return !(fields.libc && fields.libc.length > 0 && fields.libc.every((libc) => libc === "musl"));
}
