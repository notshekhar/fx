/** Reading a collection's folder: one request per file, folders as they are on disk. */
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";

import { EMPTY_DRAFT, type EnvironmentDraft, type RequestDraft, type ScopeDraft, type TreeNode } from "@oren/api-client";

import { looksLikeRequest, readRequest } from "./requestFile.js";
import { parseDotenv, readEnvironment, readScope, scopeSeq } from "./scopeFile.js";
import { YamlFile } from "./yaml.js";

/** A folder with one of these is a collection. The second is Bruno's name for it. */
export const MARKER_FILES = ["ping.yml", "opencollection.yml"] as const;
export const FOLDER_FILE = "folder.yml";
export const ENVIRONMENTS_DIR = "environments";
const RESERVED = new Set<string>([...MARKER_FILES, FOLDER_FILE]);
/** Never requests, and slow to walk. */
const SKIPPED_DIRS = new Set([
  ENVIRONMENTS_DIR, "node_modules", "build", "dist", "target", "vendor", "Pods", "DerivedData", "__pycache__", "venv", "coverage",
]);
const MAX_DEPTH = 12;
/** How much of a request's docs the list carries, for search. */
const ABOUT_LENGTH = 300;

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export interface ScannedEnvironment {
  readonly path: string;
  readonly draft: EnvironmentDraft;
}

export interface Scan {
  readonly markerPath: string;
  readonly settings: ScopeDraft;
  readonly nodes: readonly TreeNode[];
  readonly environments: readonly ScannedEnvironment[];
  readonly dotenv: Readonly<Record<string, string>>;
  /** What each folder with a `folder.yml` shares, by its path. */
  readonly folders: ReadonlyMap<string, ScopeDraft>;
  /** Every request as it is saved, by its path. */
  readonly requests: ReadonlyMap<string, RequestDraft>;
}

export function isYaml(name: string): boolean {
  return [".yml", ".yaml"].includes(extname(name));
}

export function isRequestFile(name: string): boolean {
  return isYaml(name) && !RESERVED.has(name) && !name.startsWith(".");
}

/** Whether a change at this path, from the collection's root, can change what a scan finds. */
export function isWatched(relative: string): boolean {
  const parts = relative.split(/[/\\]/).filter(Boolean);
  const last = parts.at(-1);
  if (last === undefined || relative === ".env") return true;
  if (parts[0] === ENVIRONMENTS_DIR) return parts.length === 1 || isYaml(last);
  if (parts.some((part) => part.startsWith(".") || SKIPPED_DIRS.has(part))) return false;
  return extname(last) === "" || isYaml(last);
}

export async function readText(path: string): Promise<string> {
  return readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
}

/** The file, or an empty one when it is broken or gone: one bad file must not hide the rest. */
async function readableFile(path: string): Promise<YamlFile> {
  try {
    return new YamlFile(await readText(path));
  } catch {
    return new YamlFile("");
  }
}

async function markerOf(root: string): Promise<string> {
  for (const name of MARKER_FILES) if (await stat(join(root, name)).catch(() => null)) return join(root, name);
  return join(root, MARKER_FILES[0]);
}

interface Parsed {
  readonly stamp: string;
  /** Null for YAML that isn't a request. */
  readonly draft: RequestDraft | null;
}

/** Scans one folder again and again, reading only the files that changed. */
export class Scanner {
  readonly #root: string;
  #parsed = new Map<string, Parsed>();

  constructor(root: string) {
    this.#root = root;
  }

  async scan(): Promise<Scan> {
    const markerPath = await markerOf(this.#root);
    const walk = { folders: new Map<string, ScopeDraft>(), requests: new Map<string, RequestDraft>(), parsed: new Map<string, Parsed>() };
    const { nodes } = await this.#walk(this.#root, 0, walk);
    this.#parsed = walk.parsed;
    return {
      markerPath,
      settings: readScope(await readableFile(markerPath), "collection", basename(this.#root)),
      nodes,
      environments: await this.#environments(),
      dotenv: parseDotenv(await readText(join(this.#root, ".env"))),
      folders: walk.folders,
      requests: walk.requests,
    };
  }

  async #walk(dir: string, depth: number, walk: { folders: Map<string, ScopeDraft>; requests: Map<string, RequestDraft>; parsed: Map<string, Parsed> }) {
    const nodes: TreeNode[] = [];
    let [name, seq, described] = [basename(dir), 0, false];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth >= MAX_DEPTH || entry.name.startsWith(".") || SKIPPED_DIRS.has(entry.name)) continue;
        const folder = await this.#walk(path, depth + 1, walk);
        // A folder of attachments only is nothing to show.
        if (folder.nodes.length > 0 || folder.described) nodes.push({ kind: "folder", path, name: folder.name, seq: folder.seq, children: folder.nodes });
      } else if (entry.name === FOLDER_FILE && depth > 0) {
        const file = await readableFile(path);
        const scope = readScope(file, "folder", name);
        walk.folders.set(dir, scope);
        [name, seq, described] = [scope.name, scopeSeq(file), true];
      } else if (isRequestFile(entry.name)) {
        const draft = await this.#request(path, walk.parsed);
        if (!draft) continue;
        walk.requests.set(path, draft);
        nodes.push(requestNode(path, draft));
      }
    }
    return { name, seq, described, nodes: nodes.toSorted(byPlace) };
  }

  async #request(path: string, parsed: Map<string, Parsed>): Promise<RequestDraft | null> {
    const found = await stat(path).catch(() => null);
    if (!found) return null;
    const stamp = `${found.mtimeMs}:${found.size}`;
    let entry = this.#parsed.get(path);
    if (entry?.stamp !== stamp) entry = { stamp, draft: await parseRequest(path) };
    parsed.set(path, entry!);
    return entry!.draft;
  }

  async #environments(): Promise<ScannedEnvironment[]> {
    const dir = join(this.#root, ENVIRONMENTS_DIR);
    const names = (await readdir(dir).catch(() => [])).filter((name) => isYaml(name) && !name.startsWith(".")).toSorted(byName.compare);
    return Promise.all(names.map(async (name) => {
      const path = join(dir, name);
      return { path, draft: readEnvironment(await readableFile(path), fileTitle(path)) };
    }));
  }
}

export function fileTitle(path: string): string {
  return basename(path, extname(path));
}

async function parseRequest(path: string): Promise<RequestDraft | null> {
  const text = await readText(path);
  if (!looksLikeRequest(text)) return null;
  try {
    return readRequest(new YamlFile(text), fileTitle(path));
  } catch {
    // Listed under its file's name; opening it says what is wrong.
    return { ...EMPTY_DRAFT, name: fileTitle(path) };
  }
}

function requestNode(path: string, { name, type, socketIO, method, url, seq, docs }: RequestDraft): TreeNode {
  return { kind: "request", path, name, type, socketIO, method, url, seq, about: docs.slice(0, ABOUT_LENGTH) };
}

/** Folders first, then by the order the files give; without one, by name after the rest. */
function byPlace(a: TreeNode, b: TreeNode): number {
  if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
  return (a.seq || Infinity) - (b.seq || Infinity) || byName.compare(a.name, b.name);
}
