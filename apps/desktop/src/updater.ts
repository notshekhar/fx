/**
 * In-app updates for the desktop shell.
 *
 * Electron's own `autoUpdater` is not an option here: on macOS it is Squirrel.Mac,
 * which refuses to install into an app that is not Developer-ID signed, and these
 * builds are ad-hoc signed (`codesign` reports `adhoc`, no TeamIdentifier). The
 * same is true of electron-updater. So this does what install.sh
 * already does, in-process: resolve the latest release, download the platform's
 * asset and check it against the published sha256. Swapping the installed copy
 * is updateInstall.ts.
 *
 * Written against an injected `fetch`, so tests drive it without a network.
 * Nothing here touches Electron; ipc/updates.ts owns that seam.
 */
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { rm } from "./installFs";
import type { Platform } from "./updateInstall";

// The install half lives in updateInstall.ts; re-exported so callers keep one import.
export * from "./updateInstall";

/** Where oren's releases are published (.github/workflows/release.yml). */
export const DEFAULT_REPO = "notshekhar/oren";

export type Arch = "arm64" | "x64";

/** The release asset for this platform, named exactly as packages/packaging/src/archive.ts emits it. */
export function assetNameFor(platform: Platform, arch: Arch): string {
  const extension = platform === "linux" ? "tar.gz" : "zip";
  return `oren-${platform}-${arch}.${extension}`;
}

/**
 * Compare two `x.y.z` versions, ignoring a leading `v` and any prerelease tail.
 *
 * Deliberately not semver-complete: releases here are plain `vX.Y.Z` tags, and a
 * dependency for three integers would be worse than the twenty lines. Returns
 * negative when `a` is older.
 */
export function compareVersions(a: string, b: string): number {
  const parse = (value: string): number[] =>
    value
      .replace(/^v/, "")
      .split("-")[0]!
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0);
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export interface AvailableRelease {
  readonly tag: string;
  readonly version: string;
  readonly assetUrl: string;
  readonly sha256Url: string;
  readonly assetName: string;
}

export type Fetch = typeof fetch;

/**
 * The newest release, or null when this build is already it.
 *
 * Resolved through the `releases/latest` redirect rather than the API, which is
 * what `install.sh` does and for the same reason: the anonymous API is rate
 * limited to 60 requests an hour per IP, and a shared network burns that fast.
 * A redirect carries the tag in its final URL and costs nothing.
 */
export async function checkForUpdate(input: {
  readonly currentVersion: string;
  readonly platform: Platform;
  readonly arch: Arch;
  readonly repo?: string;
  readonly fetchImpl?: Fetch;
}): Promise<AvailableRelease | null> {
  const repo = input.repo ?? DEFAULT_REPO;
  const doFetch = input.fetchImpl ?? fetch;
  const tag = await latestReleaseTag(repo, doFetch);

  // Only ever forward. A machine running a build newer than the published one
  // (a local build, a rolled-back release) must not be dragged backwards.
  if (compareVersions(tag, input.currentVersion) <= 0) return null;

  const assetName = assetNameFor(input.platform, input.arch);

  // A release can be missing this platform's build — a package job that
  // failed, or assets still uploading. Offering it would put "Update
  // available" in front of everyone and then fail the download on a missing
  // checksum, so check the asset is really there first.
  const latest = releaseFor(repo, tag, assetName);
  const head = await doFetch(latest.assetUrl, { method: "HEAD", redirect: "follow" }).catch(() => null);
  if (head?.ok) return latest;

  const fallbackTag = await newestTagWithAsset(repo, assetName, doFetch);
  if (!fallbackTag || compareVersions(fallbackTag, input.currentVersion) <= 0) return null;
  return releaseFor(repo, fallbackTag, assetName);
}

/** The tag `releases/latest` redirects to. */
async function latestReleaseTag(repo: string, doFetch: Fetch): Promise<string> {
  const response = await doFetch(`https://github.com/${repo}/releases/latest`, {
    method: "HEAD",
    redirect: "follow",
  });
  const tag = response.url.split("/").pop() ?? "";
  if (!/^v\d/.test(tag)) throw new Error(`could not resolve the latest release tag (got "${tag}")`);
  return tag;
}

function releaseFor(repo: string, tag: string, assetName: string): AvailableRelease {
  const base = `https://github.com/${repo}/releases/download/${tag}`;
  return {
    tag,
    version: tag.replace(/^v/, ""),
    assetName,
    assetUrl: `${base}/${assetName}`,
    sha256Url: `${base}/${assetName}.sha256`,
  };
}

/**
 * The newest published release that carries `assetName`, or null.
 *
 * The releases list is the rate-limited API, but this runs a few times a day,
 * and a failure just means "nothing to offer".
 */
async function newestTagWithAsset(
  repo: string,
  assetName: string,
  doFetch: Fetch,
): Promise<string | null> {
  try {
    const response = await doFetch(`https://api.github.com/repos/${repo}/releases?per_page=30`, {
      headers: { accept: "application/vnd.github+json" },
    });
    if (!response.ok) return null;
    const releases = (await response.json()) as Array<{
      tag_name?: string;
      draft?: boolean;
      prerelease?: boolean;
      assets?: Array<{ name?: string }>;
    }>;
    const withAsset = releases.find(
      (r) => !r.draft && !r.prerelease && r.tag_name && r.assets?.some((a) => a.name === assetName),
    );
    return withAsset?.tag_name ?? null;
  } catch {
    return null;
  }
}

/**
 * Download the asset and verify it before anything is allowed to touch the install.
 *
 * The checksum is not optional here, unlike in install.sh where a
 * missing one is tolerated. This runs unattended against a directory the user
 * cannot easily repair, and a truncated 400MB archive that installs is far worse
 * than one that refuses to: the app would be replaced by a broken copy and there
 * would be no working build left to retry from.
 */
export async function downloadRelease(input: {
  readonly release: AvailableRelease;
  readonly destinationDir: string;
  readonly fetchImpl?: Fetch;
  readonly onProgress?: (percent: number) => void;
}): Promise<string> {
  const doFetch = input.fetchImpl ?? fetch;
  await mkdir(input.destinationDir, { recursive: true });
  const target = join(input.destinationDir, input.release.assetName);
  await rm(target, { force: true });

  const expected = await readChecksum(doFetch, input.release.sha256Url);

  const response = await doFetch(input.release.assetUrl, { redirect: "follow" });
  if (!response.ok || !response.body) {
    throw new Error(`download failed: ${response.status} ${input.release.assetUrl}`);
  }
  const total = Number(response.headers.get("content-length") ?? 0);
  const hash = createHash("sha256");
  let received = 0;
  let lastReported = -1;

  // The DOM and node stream types disagree about ReadableStream; the value is
  // the same object either way.
  const source = Readable.fromWeb(response.body as unknown as Parameters<typeof Readable.fromWeb>[0]);
  source.on("data", (chunk: Buffer) => {
    hash.update(chunk);
    received += chunk.length;
    if (total <= 0 || !input.onProgress) return;
    const percent = Math.min(100, Math.floor((received / total) * 100));
    // Only on change: a byte-level callback would be thousands of IPC messages.
    if (percent !== lastReported) {
      lastReported = percent;
      input.onProgress(percent);
    }
  });
  await pipeline(source, createWriteStream(target));

  const actual = hash.digest("hex");
  if (actual !== expected) {
    await rm(target, { force: true });
    throw new Error(`checksum mismatch: expected ${expected}, got ${actual}`);
  }
  return target;
}

async function readChecksum(doFetch: Fetch, url: string): Promise<string> {
  const response = await doFetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`no published checksum at ${url} (${response.status})`);
  const text = await response.text();
  const digest = text.trim().split(/\s+/)[0] ?? "";
  if (!/^[0-9a-f]{64}$/i.test(digest)) throw new Error(`unusable checksum at ${url}`);
  return digest.toLowerCase();
}
