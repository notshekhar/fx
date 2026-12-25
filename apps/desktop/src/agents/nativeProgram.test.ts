/**
 * An agent's program on first start: fetched once from a fake npm registry,
 * checked against its sha512, unpacked with the real `tar`, and handed to the
 * adapter in its variable — never when the platform package is already
 * installed — and deleted once an update brings its own.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { openStore } from "../store/index.js";
import { findPackage, NativeProgram } from "./nativeProgram.js";
import { CLAUDE_PROGRAM, CODEX_PROGRAM, NativePrograms } from "./nativePrograms.js";
import { recordInstall, type InstalledAgent } from "./registry.js";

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
    if (url === "https://registry.test/codex.tgz") return new Response(new Uint8Array(bytes), { headers: { "content-length": String(bytes.length) } });
    return new Response("missing", { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, urls };
}

function codexNative(root: string, wrapperDir: string, fetchImpl: typeof fetch) {
  return new NativeProgram(CODEX_PROGRAM, { root, fetch: fetchImpl, wrapperDir: () => wrapperDir, platform: "darwin-arm64" });
}

describe("NativeProgram", () => {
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

  test("tells everyone waiting how much has arrived, up to all of it", async () => {
    const native = codexNative(tempDir(), wrapper(), registry(tarball()).fetchImpl);
    const seen: number[][] = [[], []];
    await Promise.all(seen.map((parts) => native.ready((part) => void parts.push(part))));
    for (const parts of seen) expect(parts.at(-1)).toBe(1);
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

describe("NativePrograms", () => {
  const update: InstalledAgent = {
    registryId: "codex-acp", version: "9.0.0", distribution: "npx", command: "codex-acp", args: [], env: {}, node: true, installedAt: 0, name: "Codex",
  };

  function programs(personEnv: NodeJS.ProcessEnv = {}) {
    const root = tempDir();
    const { settings } = openStore(join(root, "oren.db"));
    const wrapperDir = wrapper();
    const all = new NativePrograms({
      root, settings, personEnv: () => personEnv, fetch: registry(tarball()).fetchImpl, wrapperDir: () => wrapperDir, platform: "darwin-arm64",
    });
    return { root, settings, all };
  }

  test("an update's own program leaves oren's unused, and it is deleted; going back fetches it again", async () => {
    const { root, settings, all } = programs();
    expect(all.isMissing("codex-cli")).toBe(true);
    await all.ready("codex-cli");
    expect(all.isMissing("codex-cli")).toBe(false);

    all.removeUnused();
    expect(existsSync(join(root, "codex-native"))).toBe(true);

    recordInstall(settings, "codex-cli", update);
    all.removeUnused();
    expect(existsSync(join(root, "codex-native"))).toBe(false);
    expect(all.env("codex-cli")).toEqual({});
    expect(all.isMissing("codex-cli")).toBe(false);

    recordInstall(settings, "codex-cli", undefined);
    await all.ready("codex-cli");
    expect(existsSync(all.env("codex-cli")["CODEX_PATH"]!)).toBe(true);
  });

  test("a program the person names is used, with nothing downloaded", async () => {
    const { root, all } = programs({ CODEX_PATH: "/opt/codex" });
    expect(all.isMissing("codex-cli")).toBe(false);
    await all.ready("codex-cli");
    expect(all.env("codex-cli")).toEqual({});
    expect(existsSync(join(root, "codex-native"))).toBe(false);
  });

  test("both real wrappers are found from their adapters, and pin a package for every target", () => {
    for (const spec of [CLAUDE_PROGRAM, CODEX_PROGRAM]) {
      const wrapperDir = findPackage(spec.wrapper, dirname(require.resolve(`${spec.adapter}/package.json`)));
      const { optionalDependencies } = JSON.parse(readFileSync(join(wrapperDir!, "package.json"), "utf8"));
      for (const platform of ["darwin-arm64", "darwin-x64", "linux-x64", "linux-arm64"]) {
        expect(spec.pinned(platform, optionalDependencies)).toBeDefined();
      }
    }
  });

  test("Claude's package is pinned under its own name", () => {
    const name = "@anthropic-ai/claude-agent-sdk-linux-x64";
    expect(CLAUDE_PROGRAM.pinned("linux-x64", { [name]: "0.3.355" })).toEqual({ name, version: "0.3.355", installedAs: name, binary: "claude" });
    expect(CLAUDE_PROGRAM.pinned("sunos-x64", {})).toBeUndefined();
  });
});
