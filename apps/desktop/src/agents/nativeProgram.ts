/**
 * An agent's native program, fetched the first time the agent starts instead
 * of shipping inside oren: they are hundreds of MB each (Codex 362, Claude 324
 * on darwin-arm64, measured 2026-12-25).
 *
 * A bundled adapter runs a small npm package that pins one package per
 * platform holding the real binary. The packaged app leaves those out
 * (packaging/stage.ts), so oren downloads exactly the version pinned from the
 * npm registry, checks it against the registry's sha512, unpacks it under
 * `<root>/<folder>/<version>`, and hands the adapter its path in a variable.
 *
 * In development the platform package is installed, and nothing happens.
 * Which programs there are, and who uses them: nativePrograms.ts.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const REGISTRY = "https://registry.npmjs.org";
/** A slow connection still finishes a ~120 MB download inside this. */
const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;

/** How much of the download has arrived, 0 to 1. Not called when the server does not say how large it is. */
export type OnProgress = (part: number) => void;

/** The platform package a wrapper pins, and where its binary is. */
export interface PlatformPackage {
  /** The name it is published under. */
  readonly name: string;
  readonly version: string;
  /** The name it installs as, which can be an alias of `name`. */
  readonly installedAs: string;
  /** The binary, from the package's own folder. */
  readonly binary: string;
}

/** One agent's program: what pins it and how its adapter is told where it is. */
export interface ProgramSpec {
  /** What the person knows it as. */
  readonly label: string;
  /** Its folder under `~/.oren/agents`. */
  readonly folder: string;
  /** The bundled adapter that runs it. */
  readonly adapter: string;
  /** The adapter's dependency whose manifest pins the platform packages. */
  readonly wrapper: string;
  /** The variable the adapter reads the binary's path from. */
  readonly variable: string;
  /** The package for `platform` (`darwin-arm64`), from the wrapper's `optionalDependencies`. */
  readonly pinned: (platform: string, pins: Readonly<Record<string, string>>) => PlatformPackage | undefined;
}

export interface NativeProgramOptions {
  /** `~/.oren/agents`. */
  readonly root: string;
  readonly fetch?: typeof fetch;
  readonly log?: (line: string) => void;
  /** The wrapper's folder; a seam so tests need no installed adapter. */
  readonly wrapperDir?: (spec: ProgramSpec) => string;
  /** `darwin-arm64`; this machine's by default. */
  readonly platform?: string;
}

interface Located {
  readonly pinned: PlatformPackage;
  /** Where the binary is, or goes once downloaded. */
  readonly binary: string;
  /** Whether the platform package is installed beside the wrapper (development). */
  readonly installed: boolean;
}

export class NativeProgram {
  readonly spec: ProgramSpec;
  readonly #options: NativeProgramOptions;
  readonly #home: string;
  #binary: string | undefined;
  #pending: Promise<void> | undefined;
  readonly #watchers = new Set<OnProgress>();

  constructor(spec: ProgramSpec, options: NativeProgramOptions) {
    this.spec = spec;
    this.#options = options;
    this.#home = join(options.root, spec.folder);
  }

  /** What the bundled adapter's environment needs: the binary's path once oren fetched it. */
  env(): Record<string, string> {
    return this.#binary ? { [this.spec.variable]: this.#binary } : {};
  }

  /** Whether `ready` has a download to do first. */
  isMissing(): boolean {
    try {
      const { installed, binary } = this.#locate();
      return !installed && !existsSync(binary);
    } catch {
      // No build for this machine: `ready` says so.
      return false;
    }
  }

  /** Makes sure the binary is in place; one download however many starts ask at once, each told how far it is. */
  async ready(onProgress?: OnProgress): Promise<void> {
    if (onProgress) this.#watchers.add(onProgress);
    try {
      await this.#start();
    } finally {
      if (onProgress) this.#watchers.delete(onProgress);
    }
  }

  /** Deletes every downloaded version; the next `ready` fetches it again. */
  remove(): void {
    this.#pending = undefined;
    this.#binary = undefined;
    rmSync(this.#home, { recursive: true, force: true });
  }

  #start(): Promise<void> {
    this.#pending ??= this.#ensure().catch((error: unknown) => {
      this.#pending = undefined;
      throw new Error(`${this.spec.label} could not download its program: ${error instanceof Error ? error.message : String(error)}`);
    });
    return this.#pending;
  }

  async #ensure(): Promise<void> {
    const { pinned, binary, installed } = this.#locate();
    if (installed) return;
    if (!existsSync(binary)) await this.#download(pinned);
    if (!existsSync(binary)) throw new Error(`the package has no ${pinned.binary}`);
    this.#binary = binary;
    pruneOthers(this.#home, pinned.version);
  }

  #locate(): Located {
    const { spec } = this;
    const platform = this.#options.platform ?? `${process.platform}-${process.arch}`;
    const wrapperDir = (this.#options.wrapperDir ?? bundledWrapperDir)(spec);
    const manifest = JSON.parse(readFileSync(join(wrapperDir, "package.json"), "utf8")) as {
      optionalDependencies?: Record<string, string>;
    };
    const pinned = spec.pinned(platform, manifest.optionalDependencies ?? {});
    if (!pinned) throw new Error(`${spec.wrapper} pins no ${platform} package`);
    return {
      pinned,
      binary: join(this.#home, pinned.version, pinned.binary),
      installed: findPackage(pinned.installedAs, wrapperDir) !== undefined,
    };
  }

  async #download({ name, version }: PlatformPackage): Promise<void> {
    const { label } = this.spec;
    const fetchImpl = this.#options.fetch ?? fetch;
    this.#options.log?.(`Downloading ${label} ${version} — the first start fetches its program`);
    const meta = await fetchJson(fetchImpl, `${REGISTRY}/${name}/${version}`);
    const dist = (meta as { dist?: { tarball?: string; integrity?: string } }).dist ?? {};
    if (!dist.tarball || !dist.integrity?.startsWith("sha512-")) throw new Error(`the registry lists no tarball for ${version}`);
    const bytes = await fetchBytes(fetchImpl, dist.tarball, (part) => {
      for (const watcher of this.#watchers) watcher(part);
    });
    const actual = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
    if (actual !== dist.integrity) throw new Error("the download did not match the registry's checksum");
    await unpackInto(bytes, this.#home, version);
    this.#options.log?.(`${label} ${version} is ready`);
  }
}

/** The wrapper the bundled adapter runs: Node's lookup from the adapter's own folder. */
function bundledWrapperDir({ adapter, wrapper }: ProgramSpec): string {
  // The runtime `require` (see registry.ts bundledManifest): Bun's bundle bakes import.meta.url to the build machine.
  const adapterDir = dirname(require.resolve(`${adapter}/package.json`));
  const dir = findPackage(wrapper, adapterDir);
  if (!dir) throw new Error(`${wrapper} is not installed`);
  return dir;
}

/**
 * The folder of package `name` as Node finds it from `dir`:
 * `node_modules/<name>` there or in any folder above. Written out because
 * `require.resolve` refuses a package whose `exports` leave out its
 * package.json (Claude's SDK), and its `paths` also searches the current
 * folder under Bun, which found the repo's own copy and skipped the download.
 */
export function findPackage(name: string, dir: string): string | undefined {
  for (let at = dir; ; at = dirname(at)) {
    const candidate = join(at, "node_modules", name);
    // Its real folder: under Bun's store a package's own dependencies are beside that, not beside the link.
    if (existsSync(join(candidate, "package.json"))) return realpathSync(candidate);
    if (dirname(at) === at) return undefined;
  }
}

async function fetchJson(fetchImpl: typeof fetch, url: string): Promise<unknown> {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response.json();
}

async function fetchBytes(fetchImpl: typeof fetch, url: string, onProgress: OnProgress): Promise<Buffer> {
  const response = await fetchImpl(url, { redirect: "follow", signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  const total = Number(response.headers.get("content-length"));
  const chunks: Uint8Array[] = [];
  let received = 0;
  for await (const chunk of response.body ?? []) {
    chunks.push(chunk);
    received += chunk.byteLength;
    if (total > 0) onProgress(Math.min(1, received / total));
  }
  return Buffer.concat(chunks);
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
