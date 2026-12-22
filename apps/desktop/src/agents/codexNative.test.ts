/**
 * Codex's program on first start: fetched once from a fake npm registry,
 * checked against its sha512, unpacked with the real `tar`, and handed to the
 * adapter as CODEX_PATH — never when the platform package is already installed.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { CodexNative } from "./codexNative.js";

const VERSION = "0.178.0-darwin-arm64";
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "oren-codex-native-"));
  dirs.push(dir);
  return dir;
}

/** `node_modules/@openai/codex` pinning the darwin-arm64 package, as the bundled wrapper does. */
function wrapper(withPlatformPackage = false): string {
  const modules = join(tempDir(), "node_modules");
  const dir = join(modules, "@openai", "codex");
  mkdirSync(dir, { recursive: true });
  const pins = { "@openai/codex-darwin-arm64": `npm:@openai/codex@${VERSION}` };
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@openai/codex", optionalDependencies: pins }));
  if (withPlatformPackage) {
    mkdirSync(join(modules, "@openai", "codex-darwin-arm64"), { recursive: true });
    writeFileSync(join(modules, "@openai", "codex-darwin-arm64", "package.json"), JSON.stringify({ name: "@openai/codex" }));
  }
  return dir;
}

/** An npm-shaped tarball: everything under `package/`, the binary at vendor/<triple>/bin/codex. */
function tarball(): Buffer {
  const dir = tempDir();
  const bin = join(dir, "package", "vendor", "aarch64-apple-darwin", "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "codex"), "#!/bin/sh\necho codex\n", { mode: 0o755 });
  execFileSync("tar", ["-czf", join(dir, "pkg.tgz"), "-C", dir, "package"]);
  return readFileSync(join(dir, "pkg.tgz"));
}

function registry(bytes: Buffer, integrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`) {
  const urls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    if (url.endsWith(`/@openai/codex/${VERSION}`)) {
      return Response.json({ dist: { tarball: "https://registry.test/codex.tgz", integrity } });
    }
    if (url === "https://registry.test/codex.tgz") return new Response(new Uint8Array(bytes));
    return new Response("missing", { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, urls };
}

function codexNative(root: string, wrapperDir: string, fetchImpl: typeof fetch) {
  return new CodexNative({ root, fetch: fetchImpl, wrapperDir: () => wrapperDir, platform: "darwin", arch: "arm64" });
}

describe("CodexNative", () => {
  test("downloads the pinned binary once and hands it over as CODEX_PATH", async () => {
    const root = tempDir();
    const { fetchImpl, urls } = registry(tarball());
    const native = codexNative(root, wrapper(), fetchImpl);
    await Promise.all([native.ready(), native.ready()]);

    const binary = join(root, "codex-native", VERSION, "vendor", "aarch64-apple-darwin", "bin", "codex");
    expect(native.env()).toEqual({ CODEX_PATH: binary });
    expect(execFileSync(binary).toString()).toBe("codex\n");
    expect(urls.filter((url) => url.endsWith(".tgz"))).toHaveLength(1);

    // A later launch finds it on disk and downloads nothing.
    const again = codexNative(root, wrapper(), registry(Buffer.alloc(0)).fetchImpl);
    await again.ready();
    expect(again.env()).toEqual({ CODEX_PATH: binary });
  });

  test("refuses a download that doesn't match the registry's checksum, and leaves nothing behind", async () => {
    const root = tempDir();
    const { fetchImpl } = registry(tarball(), "sha512-AAAA");
    const native = codexNative(root, wrapper(), fetchImpl);
    await expect(native.ready()).rejects.toThrow("Codex could not download its program: the download did not match");
    expect(native.env()).toEqual({});
    expect(existsSync(join(root, "codex-native", VERSION))).toBe(false);
  });

  test("does nothing when the platform package is installed beside the wrapper (development)", async () => {
    const { fetchImpl, urls } = registry(tarball());
    const native = codexNative(tempDir(), wrapper(true), fetchImpl);
    await native.ready();
    expect(native.env()).toEqual({});
    expect(urls).toEqual([]);
  });

  test("clears out a version an older oren left", async () => {
    const root = tempDir();
    mkdirSync(join(root, "codex-native", "0.170.0-darwin-arm64"), { recursive: true });
    await codexNative(root, wrapper(), registry(tarball()).fetchImpl).ready();
    expect(readdirSync(join(root, "codex-native"))).toEqual([VERSION]);
  });
});
