/** One open collection: what its folder holds now, and what this session added on top. */
import { watch, type FSWatcher } from "node:fs";
import { dirname, relative, sep } from "node:path";

import type { EnvironmentDraft, EnvironmentRow, RequestDraft } from "@oren/api-client";

import type { ApiCollections } from "../store/index.js";
import { CookieJar } from "./cookies.js";
import type { RequestScope } from "./scopes.js";
import { isWatched, Scanner, type Scan, type ScannedEnvironment } from "./scan.js";

/** One save is several file events. */
const SETTLE_MS = 100;

export class OpenCollection {
  readonly root: string;
  readonly cookies = new CookieJar();
  /** What scripts set with `oren.vars`, until oren quits. */
  readonly runtime: Record<string, string> = {};
  readonly #store: ApiCollections;
  readonly #changed: () => void;
  readonly #scanner: Scanner;
  /** What scripts set in each environment without saving it; null for one they removed. */
  readonly #scripted = new Map<string, Record<string, string | null>>();
  #scan: Promise<Scan>;
  #watcher: FSWatcher | null = null;
  #settling: NodeJS.Timeout | undefined;

  constructor(root: string, store: ApiCollections, changed: () => void) {
    this.root = root;
    this.#store = store;
    this.#changed = changed;
    this.#scanner = new Scanner(root);
    this.#scan = this.#rescan();
    this.#watch();
  }

  get(): Promise<Scan> {
    return this.#scan;
  }

  /** Reads the folder again, after oren itself changed it. */
  async refresh(): Promise<Scan> {
    this.#scan = this.#rescan();
    const scan = await this.#scan;
    this.#changed();
    return scan;
  }

  #rescan(): Promise<Scan> {
    const scan = this.#scanner.scan();
    // Whoever asks for it gets the error; without this Node also reports it as nobody's.
    scan.catch(() => {});
    return scan;
  }

  #watch(): void {
    try {
      this.#watcher = watch(this.root, { recursive: true }, (_event, name) => {
        if (name !== null && !isWatched(String(name))) return;
        clearTimeout(this.#settling);
        this.#settling = setTimeout(() => void this.refresh().catch(() => this.#changed()), SETTLE_MS);
      });
      this.#watcher.on("error", () => this.#watcher?.close());
    } catch {
      // Gone, or a disk that can't be watched: it is read again when oren changes it.
    }
  }

  close(): void {
    clearTimeout(this.#settling);
    this.#watcher?.close();
  }

  /** The chosen environment, as the file has it plus secrets and what scripts set. */
  environment(scan: Scan): (ScannedEnvironment & { readonly draft: EnvironmentDraft }) | null {
    const name = this.#store.environmentOf(this.root);
    const found = scan.environments.find(({ draft }) => draft.name === name);
    if (!found) return null;
    const scripted = this.#scripted.get(found.path) ?? {};
    const rows = this.withSecrets(found).variables;
    const kept = rows.filter((row) => scripted[row.name] !== null).map((row): EnvironmentRow => {
      const value = scripted[row.name];
      return value === undefined || value === null ? row : { ...row, value, enabled: true };
    });
    const added = Object.entries(scripted).flatMap(([key, value]): EnvironmentRow[] =>
      value === null || rows.some((row) => row.name === key) ? [] : [{ name: key, value, enabled: true, secret: false }],
    );
    return { ...found, draft: { ...found.draft, variables: [...kept, ...added] } };
  }

  withSecrets({ path, draft }: ScannedEnvironment): EnvironmentDraft {
    const secrets = this.#store.secretsOf(path);
    return { ...draft, variables: draft.variables.map((row) => (row.secret ? { ...row, value: secrets[row.name] ?? "" } : row)) };
  }

  /** What a script set in an environment; `null` takes a variable away. */
  scriptEnvironment(path: string, changes: Readonly<Record<string, string | null>>): void {
    this.#scripted.set(path, { ...this.#scripted.get(path), ...changes });
  }

  /** The file has these now: every one, or the ones named. */
  forgetScripted(path: string, names?: readonly string[]): void {
    if (!names) this.#scripted.delete(path);
    for (const name of names ?? []) delete this.#scripted.get(path)?.[name];
  }

  /** Everything around the request at `path`. */
  scopeOf(scan: Scan, path: string): RequestScope {
    const folders = [];
    for (let dir = dirname(path); dir !== this.root && isUnder(dir, this.root); dir = dirname(dir)) {
      const scope = scan.folders.get(dir);
      if (scope) folders.push(scope);
    }
    return {
      root: this.root,
      collection: scan.settings,
      folders,
      environment: this.environment(scan)?.draft ?? null,
      runtime: this.runtime,
      dotenv: scan.dotenv,
    };
  }

  /** The requests under a folder, in the order they are listed. */
  requestsUnder(scan: Scan, dir: string): { readonly path: string; readonly draft: RequestDraft }[] {
    const listed: { path: string; draft: RequestDraft }[] = [];
    const walk = (nodes: Scan["nodes"]) => {
      for (const node of nodes) {
        if (node.kind === "folder") walk(node.children);
        else if (isUnder(node.path, dir)) listed.push({ path: node.path, draft: scan.requests.get(node.path)! });
      }
    };
    walk(scan.nodes);
    return listed;
  }
}

export function isUnder(path: string, dir: string): boolean {
  const from = relative(dir, path);
  return from !== "" && from !== ".." && !from.startsWith(`..${sep}`) && !/^[A-Za-z]:|^[/\\]/.test(from);
}
