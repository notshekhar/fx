/** Changes to a collection's files: requests, folders, environments. */
import { createHash } from "node:crypto";
import { mkdir, readdir, rename, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";

import { EMPTY_DRAFT, NO_AUTH, type EnvironmentDraft, type RequestDraft, type ScopeDraft } from "@oren/api-client";

import type { ApiCollections } from "../store/index.js";
import { isUnder, type OpenCollection } from "./openCollection.js";
import { readRequest, writeRequest } from "./requestFile.js";
import { ENVIRONMENTS_DIR, fileTitle, FOLDER_FILE, isRequestFile, MARKER_FILES, readText } from "./scan.js";
import { readScope, writeEnvironment, writeScope, type ScopeKind } from "./scopeFile.js";
import { YamlFile } from "./yaml.js";

/** A file as it was read, so a save can tell when someone else changed it since. */
export interface Opened<Draft> {
  readonly draft: Draft;
  readonly revision: string;
}

export type Saved<Draft> = (Opened<Draft> & { readonly path: string }) | { readonly conflict: true };

export interface SaveOptions {
  readonly revision: string;
  /** Saves over what someone else wrote. */
  readonly force: boolean;
}

export type Trash = (path: string) => Promise<void>;

function revisionOf(text: string): string {
  return createHash("sha1").update(text).digest("hex");
}

async function exists(path: string): Promise<boolean> {
  return (await stat(path).catch(() => null)) !== null;
}

/** The name as a file can have it. */
export function fileName(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, "-").replace(/^[\s.]+|\s+$/g, "") || "Untitled";
}

function kebab(name: string): string {
  return name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join("-");
}

/** "Name", "Name 2", … until nothing is called that. */
async function freeName(dir: string, base: string, extension: string): Promise<{ readonly name: string; readonly path: string }> {
  for (let count = 1; ; count += 1) {
    const name = count === 1 ? base : `${base} ${count}`;
    const path = join(dir, fileName(name) + extension);
    if (!(await exists(path))) return { name, path };
  }
}

/** Rows know where they stood in the file they came from; in another version of it, that means nothing. */
function withoutOrigins<T>(draft: T): T {
  return JSON.parse(JSON.stringify(draft, (key, value: unknown) => (key === "origin" ? undefined : value))) as T;
}

const NEW_NAMES: Readonly<Record<string, string>> = { websocket: "New WebSocket", udp: "New UDP", graphql: "New GraphQL" };
const NEW_URLS: Readonly<Record<string, string>> = { websocket: "wss://echo.websocket.org", udp: "udp://127.0.0.1:4010" };

/** What a new request of a type starts as. */
export function newDraft(type: string): RequestDraft {
  return {
    ...EMPTY_DRAFT,
    type,
    name: NEW_NAMES[type] ?? "New Request",
    url: NEW_URLS[type] ?? "",
    method: type === "graphql" ? "POST" : "GET",
    auth: { ...NO_AUTH, mode: type === "udp" ? "none" : "inherit" },
  };
}

export class CollectionEdits {
  readonly #collection: OpenCollection;
  readonly #store: ApiCollections;
  readonly #trash: Trash;

  constructor(collection: OpenCollection, store: ApiCollections, trash: Trash) {
    this.#collection = collection;
    this.#store = store;
    this.#trash = trash;
  }

  /** A path the panel sent, kept to this collection. */
  #own(path: string, allowRoot = false): string {
    const { root } = this.#collection;
    if (!isUnder(path, root) && !(allowRoot && path === root)) throw new Error("That isn't in this collection.");
    return path;
  }

  async #save<Draft>(path: string, draft: Draft, { revision, force }: SaveOptions, write: (file: YamlFile, draft: Draft) => void): Promise<string | null> {
    const before = await readText(path);
    const changed = revisionOf(before) !== revision;
    if (changed && !force) return null;
    const file = new YamlFile(before);
    write(file, changed ? withoutOrigins(draft) : draft);
    const text = file.toString();
    if (text !== before) await writeFile(path, text);
    return text;
  }

  async readRequest(path: string): Promise<Opened<RequestDraft>> {
    const text = await readText(this.#own(path));
    if (text === "") throw new Error("This request's file is gone or empty.");
    return { draft: readRequest(new YamlFile(text), fileTitle(path)), revision: revisionOf(text) };
  }

  async saveRequest(path: string, draft: RequestDraft, options: SaveOptions): Promise<Saved<RequestDraft>> {
    const before = (await this.#collection.get()).requests.get(this.#own(path))?.name ?? "";
    const text = await this.#save(path, draft, options, writeRequest);
    if (text === null) return { conflict: true };
    const moved = await renamed(path, before, draft.name);
    await this.#collection.refresh();
    return { ...(await this.readRequest(moved)), path: moved };
  }

  async createRequest(dir: string, draft: RequestDraft): Promise<string> {
    const { name, path } = await freeName(this.#own(dir, true), draft.name, ".yml");
    const siblings = (await readdir(dir)).filter(isRequestFile).length;
    const file = new YamlFile("");
    writeRequest(file, withoutOrigins({ ...draft, name, seq: siblings + 1 }));
    await writeFile(path, file.toString(), { flag: "wx" });
    await this.#collection.refresh();
    return path;
  }

  async duplicate(path: string): Promise<string> {
    const text = await readText(this.#own(path));
    const file = new YamlFile(text);
    const draft = readRequest(file, fileTitle(path));
    const copy = await freeName(dirname(path), `${draft.name} copy`, extname(path));
    writeRequest(file, { ...draft, name: copy.name });
    await writeFile(copy.path, file.toString(), { flag: "wx" });
    await this.#collection.refresh();
    return copy.path;
  }

  async createFolder(dir: string, wanted = "New Folder"): Promise<string> {
    const { name, path } = await freeName(this.#own(dir, true), wanted, "");
    await mkdir(path);
    const file = new YamlFile("");
    writeScope(file, "folder", readScope(file, "folder", name));
    await writeFile(join(path, FOLDER_FILE), file.toString());
    await this.#collection.refresh();
    return path;
  }

  async remove(path: string): Promise<void> {
    await this.#trash(this.#own(path));
    await this.#collection.refresh();
  }

  async #scopeFile(dir: string): Promise<{ readonly path: string; readonly kind: ScopeKind }> {
    if (this.#own(dir, true) !== this.#collection.root) return { path: join(dir, FOLDER_FILE), kind: "folder" };
    return { path: (await this.#collection.get()).markerPath, kind: "collection" };
  }

  async readScope(dir: string): Promise<Opened<ScopeDraft>> {
    const { path, kind } = await this.#scopeFile(dir);
    const text = await readText(path);
    return { draft: readScope(new YamlFile(text), kind, fileTitle(dir)), revision: revisionOf(text) };
  }

  async saveScope(dir: string, draft: ScopeDraft, options: SaveOptions): Promise<Saved<ScopeDraft>> {
    const { path, kind } = await this.#scopeFile(dir);
    const text = await this.#save(path, draft, options, (file, changed) => writeScope(file, kind, changed));
    if (text === null) return { conflict: true };
    await this.#collection.refresh();
    return { ...(await this.readScope(dir)), path: dir };
  }

  async readEnvironment(path: string): Promise<Opened<EnvironmentDraft>> {
    const revision = revisionOf(await readText(this.#own(path)));
    const found = (await this.#collection.refresh()).environments.find((environment) => environment.path === path);
    if (!found) throw new Error("This environment's file is gone.");
    return { draft: this.#collection.withSecrets(found), revision };
  }

  async saveEnvironment(path: string, draft: EnvironmentDraft, options: SaveOptions): Promise<Saved<EnvironmentDraft>> {
    const { root } = this.#collection;
    const before = (await this.#collection.get()).environments.find((environment) => environment.path === this.#own(path));
    if ((await this.#save(path, draft, options, writeEnvironment)) === null) return { conflict: true };
    this.#store.saveSecrets(path, Object.fromEntries(draft.variables.filter(({ secret, name }) => secret && name !== "").map(({ name, value }) => [name, value])));
    this.#collection.forgetScripted(path);
    if (before?.draft.name === this.#store.environmentOf(root)) this.#store.chooseEnvironment(root, draft.name);
    return { ...(await this.readEnvironment(path)), path };
  }

  /** `choose`: requests use it from now on. */
  async createEnvironment(name: string, choose = true): Promise<string> {
    const dir = join(this.#collection.root, ENVIRONMENTS_DIR);
    await mkdir(dir, { recursive: true });
    const free = await freeName(dir, name.trim() || "Local", ".yml");
    const file = new YamlFile("");
    writeEnvironment(file, { name: free.name, variables: [] });
    await writeFile(free.path, file.toString(), { flag: "wx" });
    if (choose) this.#store.chooseEnvironment(this.#collection.root, free.name);
    await this.#collection.refresh();
    return free.path;
  }

  async removeEnvironment(path: string): Promise<void> {
    await this.remove(path);
    this.#store.forgetSecrets(path);
  }

  /** Saves what scripts set with `{ persist: true }`, and only that. */
  async persistVariables(path: string, changes: Readonly<Record<string, string | null>>): Promise<void> {
    const { draft, revision } = await this.readEnvironment(path);
    const kept = draft.variables.filter(({ name }) => changes[name] !== null).map((row) => ({ ...row, value: changes[row.name] ?? row.value }));
    const added = Object.entries(changes)
      .filter(([name, value]) => value !== null && !draft.variables.some((row) => row.name === name))
      .map(([name, value]) => ({ name, value: value!, enabled: true, secret: false }));
    const text = await this.#save(path, { ...draft, variables: [...kept, ...added] }, { revision, force: true }, writeEnvironment);
    if (text !== null) this.#store.saveSecrets(path, Object.fromEntries(kept.filter(({ secret }) => secret).map(({ name, value }) => [name, value])));
    await this.#collection.refresh();
  }
}

/** A file named after its request follows the request's new name, in the same style; any other name was chosen. */
async function renamed(path: string, before: string, name: string): Promise<string> {
  if (before === "" || before === name) return path;
  const style = [fileName, kebab].find((candidate) => candidate(before) === fileTitle(path));
  const wanted = style?.(name);
  if (!wanted) return path;
  const target = join(dirname(path), wanted + extname(path));
  if (target === path || (await exists(target))) return path;
  await rename(path, target);
  return target;
}

/** Makes a folder a collection, unless it is one. */
export async function ensureCollection(root: string, name: string): Promise<void> {
  await mkdir(root, { recursive: true });
  for (const marker of MARKER_FILES) if (await exists(join(root, marker))) return;
  const file = new YamlFile("");
  writeScope(file, "collection", { ...readScope(file, "collection", name) });
  await writeFile(join(root, MARKER_FILES[0]), file.toString(), { flag: "wx" });
}
