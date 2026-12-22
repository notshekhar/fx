/**
 * Codex's native program, fetched the first time Codex starts instead of
 * shipping inside oren (362 MB on darwin-arm64, measured 2026-12-21).
 *
 * The bundled adapter (codex-acp) runs `@openai/codex`, a small wrapper that
 * looks for a per-platform package holding the real binary. The packaged app
 * leaves that package out (packaging/stage.ts), so oren downloads exactly the
 * version the wrapper pins from the npm registry, checks it against the
 * registry's sha512, unpacks it under `<root>/codex-native/<version>`, and
 * hands the adapter its path as `CODEX_PATH`, which codex-acp honours.
 *
 * In development the platform package is installed, and nothing happens.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const REGISTRY = "https://registry.npmjs.org";
/** A slow connection still finishes a ~120 MB download inside this. */
const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;
const CODEX_ADAPTER = "@agentclientprotocol/codex-acp";

/** The Rust target triple each platform package is built for, as codex's own wrapper names them. */
const TRIPLES: Record<string, string> = {
  "darwin-arm64": "aarch64-apple-darwin",
  "darwin-x64": "x86_64-apple-darwin",
  "linux-arm64": "aarch64-unknown-linux-musl",
  "linux-x64": "x86_64-unknown-linux-musl",
};

export interface CodexNativeOptions {
  /** `~/.oren/agents`. */
  readonly root: string;
  readonly fetch?: typeof fetch;
  readonly log?: (line: string) => void;
  /** The `@openai/codex` wrapper's folder; a seam so tests need no installed adapter. */
  readonly wrapperDir?: () => string;
  readonly platform?: string;
  readonly arch?: string;
}

interface Pinned {
  /** `0.178.0-darwin-arm64`: the platform package's version, which npm publishes under `@openai/codex`. */
  readonly version: string;
  readonly triple: string;
  /** Whether the platform package is installed beside the wrapper (development). */
  readonly installed: boolean;
}

export class CodexNative {
  readonly #options: CodexNativeOptions;
  #binary: string | undefined;
  #pending: Promise<void> | undefined;

  constructor(options: CodexNativeOptions) {
    this.#options = options;
  }

  /** What the bundled adapter's environment needs: `CODEX_PATH` once oren fetched the binary. */
  env(): Record<string, string> {
    return this.#binary ? { CODEX_PATH: this.#binary } : {};
  }

  /** Makes sure the binary is in place; one download however many starts ask at once. */
  ready(): Promise<void> {
    this.#pending ??= this.#ensure().catch((error: unknown) => {
      this.#pending = undefined;
      throw new Error(`Codex could not download its program: ${error instanceof Error ? error.message : String(error)}`);
    });
    return this.#pending;
  }

  async #ensure(): Promise<void> {
    const pinned = this.#pinned();
    if (pinned.installed) return;
    const home = join(this.#options.root, "codex-native");
    const binary = join(home, pinned.version, "vendor", pinned.triple, "bin", "codex");
    if (!existsSync(binary)) await this.#download(pinned.version, home);
    if (!existsSync(binary)) throw new Error(`the package has no ${pinned.triple} binary`);
    this.#binary = binary;
    pruneOthers(home, pinned.version);
  }

  #pinned(): Pinned {
    const platformKey = `${this.#options.platform ?? process.platform}-${this.#options.arch ?? process.arch}`;
    const triple = TRIPLES[platformKey];
    if (!triple) throw new Error(`no Codex build for ${platformKey}`);
    const wrapperDir = (this.#options.wrapperDir ?? bundledWrapperDir)();
    const manifest = JSON.parse(readFileSync(join(wrapperDir, "package.json"), "utf8")) as {
      optionalDependencies?: Record<string, string>;
    };
    const alias = manifest.optionalDependencies?.[`@openai/codex-${platformKey}`];
    const version = /^npm:@openai\/codex@(.+)$/.exec(alias ?? "")?.[1];
    if (!version) throw new Error(`@openai/codex pins no ${platformKey} package`);
    return { version, triple, installed: resolvesFrom(wrapperDir, `@openai/codex-${platformKey}/package.json`) };
  }

  async #download(version: string, home: string): Promise<void> {
    const fetchImpl = this.#options.fetch ?? fetch;
    this.#options.log?.(`Downloading Codex ${version} — the first start fetches its program`);
    const meta = await fetchJson(fetchImpl, `${REGISTRY}/@openai/codex/${version}`);
    const dist = (meta as { dist?: { tarball?: string; integrity?: string } }).dist ?? {};
    if (!dist.tarball || !dist.integrity?.startsWith("sha512-")) throw new Error(`the registry lists no tarball for ${version}`);
    const bytes = await fetchBytes(fetchImpl, dist.tarball);
    const actual = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
    if (actual !== dist.integrity) throw new Error("the download did not match the registry's checksum");
    await unpackInto(bytes, home, version);
    this.#options.log?.(`Codex ${version} is ready`);
  }
}

/** Whether `spec` runs the adapter bundled with oren — an installed update brings its own Codex. */
export function usesBundledCodex(spec: { readonly adapter?: string; readonly installed?: unknown }): boolean {
  return spec.adapter === CODEX_ADAPTER && !spec.installed;
}

/** Where the bundled adapter's `@openai/codex` resolves — Node's lookup from the adapter's own folder. */
function bundledWrapperDir(): string {
  // The runtime `require` (see registry.ts bundledManifest): Bun's bundle bakes import.meta.url to the build machine.
  const adapterDir = dirname(require.resolve(`${CODEX_ADAPTER}/package.json`));
  return dirname(require.resolve("@openai/codex/package.json", { paths: [adapterDir] }));
}

/**
 * Whether `request` resolves from `dir` the way Node resolves a package:
 * `node_modules/<request>` in `dir` or any folder above it. Written out
 * because `require.resolve`'s `paths` also searches the current folder under
 * Bun, which found the repo's own copy and skipped the download.
 */
function resolvesFrom(dir: string, request: string): boolean {
  for (let at = dir; ; at = dirname(at)) {
    if (existsSync(join(at, "node_modules", request))) return true;
    if (dirname(at) === at) return false;
  }
}

async function fetchJson(fetchImpl: typeof fetch, url: string): Promise<unknown> {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response.json();
}

async function fetchBytes(fetchImpl: typeof fetch, url: string): Promise<Buffer> {
  const response = await fetchImpl(url, { redirect: "follow", signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

/**
 * Unpacks beside the final folder and renames it into place, so a crash
 * mid-unpack never leaves a half folder that looks installed.
 */
async function unpackInto(tarball: Buffer, home: string, version: string): Promise<void> {
  mkdirSync(home, { recursive: true });
  const staging = join(home, `.${version}-${process.pid}-${Date.now()}`);
  const archive = `${staging}.tgz`;
  mkdirSync(staging);
  try {
    writeFileSync(archive, tarball);
    // npm tarballs hold everything under `package/`.
    await run("tar", ["-xzf", archive, "-C", staging, "--strip-components=1"], { timeout: DOWNLOAD_TIMEOUT_MS });
    rmSync(join(home, version), { recursive: true, force: true });
    renameSync(staging, join(home, version));
  } finally {
    rmSync(archive, { force: true });
    rmSync(staging, { recursive: true, force: true });
  }
}

/** Older versions left by earlier oren releases: each is hundreds of MB. */
function pruneOthers(home: string, keep: string): void {
  for (const name of readdirSync(home)) {
    if (name !== keep) rmSync(join(home, name), { recursive: true, force: true });
  }
}
