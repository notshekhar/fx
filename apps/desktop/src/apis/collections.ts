/** The collections open in each project, and the ones it could open. */
import { existsSync } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { Collection, MockState } from "@oren/api-client";

import type { ApiCollections } from "../store/index.js";
import { CollectionEdits, ensureCollection, fileName, type Trash } from "./collectionEdits.js";
import { OpenCollection } from "./openCollection.js";
import { MARKER_FILES } from "./scan.js";

/** How deep in a project a collection is looked for. */
const LOOK_DEPTH = 3;
const NOT_LOOKED_IN = new Set(["node_modules", "dist", "build", "target", "vendor", "Pods"]);

export interface CollectionsOptions {
  readonly store: ApiCollections;
  readonly trash: Trash;
  readonly mockState: (root: string) => MockState;
  /** A collection's files changed. */
  readonly changed: (root: string) => void;
  /** A project has another set of collections open. */
  readonly listed: (project: string) => void;
  /** The home Ping's own list of collections is in. */
  readonly home?: string;
}

export interface OpenedCollection {
  readonly collection: OpenCollection;
  readonly edits: CollectionEdits;
}

export class Collections {
  readonly #options: CollectionsOptions;
  readonly #open = new Map<string, OpenedCollection>();

  constructor(options: CollectionsOptions) {
    this.#options = options;
  }

  get(root: string): OpenedCollection {
    const { store, trash, changed } = this.#options;
    let opened = this.#open.get(root);
    if (!opened) {
      const collection = new OpenCollection(root, store, () => changed(root));
      opened = { collection, edits: new CollectionEdits(collection, store, trash) };
      this.#open.set(root, opened);
    }
    return opened;
  }

  list(project: string): Promise<Collection[]> {
    return Promise.all(this.#options.store.roots(project).map((root) => this.#describe(root)));
  }

  async #describe(root: string): Promise<Collection> {
    const { store, mockState } = this.#options;
    const shared = { root, environment: store.environmentOf(root), mock: mockState(root) };
    try {
      const { settings, nodes, environments } = await this.get(root).collection.get();
      return { ...shared, name: settings.name, nodes, environments: environments.map(({ path, draft }) => ({ path, name: draft.name })), error: null };
    } catch {
      // Read afresh next time: the disk or folder may be back.
      this.#forget(root);
      return { ...shared, name: basename(root), nodes: [], environments: [], error: `There is no folder at ${root}.` };
    }
  }

  /** Opens a folder in a project. Any folder can be a collection. */
  async open(project: string, path: string): Promise<string> {
    const root = await realpath(path).catch(() => {
      throw new Error(`There is no folder at ${path}.`);
    });
    if (!(await stat(root)).isDirectory()) throw new Error(`${path} isn't a folder.`);
    await ensureCollection(root, basename(root));
    this.#options.store.add(project, root);
    this.#options.listed(project);
    return root;
  }

  /** Starts a collection in a folder of its own, in the project unless told otherwise. */
  async create(project: string, name: string, parent: string): Promise<string> {
    const root = join(parent, fileName(name));
    if (existsSync(root)) throw new Error(`There is already something at ${root}.`);
    await ensureCollection(root, name);
    return this.open(project, root);
  }

  /** Takes it off the project's list; its files stay. Answers whether another project still has it. */
  close(project: string, root: string): boolean {
    const kept = this.#options.store.remove(project, root);
    if (!kept) this.#forget(root);
    this.#options.listed(project);
    return kept;
  }

  #forget(root: string): void {
    this.#open.get(root)?.collection.close();
    this.#open.delete(root);
  }

  closeAll(): void {
    for (const root of this.#open.keys()) this.#forget(root);
  }

  /** Collections in the project's folder, and Ping's, that the project hasn't opened. */
  async suggestions(project: string): Promise<{ readonly project: string[]; readonly ping: string[] }> {
    const open = new Set(this.#options.store.roots(project));
    const unopened = async (paths: readonly string[]) => {
      const real = await Promise.all(paths.map((path) => realpath(path).catch(() => null)));
      return [...new Set(real)].filter((path) => path !== null && !open.has(path)) as string[];
    };
    const inside = await unopened(await collectionsIn(project, LOOK_DEPTH));
    const ping = await unopened(pingCollections(this.#options.home ?? homedir()));
    return { project: inside, ping: ping.filter((path) => !inside.includes(path)) };
  }
}

async function collectionsIn(dir: string, depth: number): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  if (entries.some(({ name }) => (MARKER_FILES as readonly string[]).includes(name))) return [dir];
  if (depth === 0) return [];
  const folders = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !NOT_LOOKED_IN.has(entry.name));
  return (await Promise.all(folders.map(({ name }) => collectionsIn(join(dir, name), depth - 1)))).flat();
}

/** What the Ping app has open, from its own list. */
function pingCollections(home: string): string[] {
  const file = join(home, ".ping", "ping.db");
  if (!existsSync(file)) return [];
  try {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      return (db.prepare("SELECT path FROM collections ORDER BY position").all() as { path: string }[]).map(({ path }) => path);
    } finally {
      db.close();
    }
  } catch {
    // Another version of Ping, or it is busy: nothing to offer.
    return [];
  }
}
