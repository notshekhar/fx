/** Each collection's mock server: its settings, and starting and stopping it. */
import type { MockClient, MockLogEntry, MockSettings, MockState } from "@oren/api-client";

import type { ApiCollections } from "../store/index.js";
import type { OpenCollection } from "./openCollection.js";
import { MockServer, mockUrl, toMock } from "./mockServer.js";
import { fillerFor, lookupIn } from "./scopes.js";

export interface MockActivity {
  readonly log: readonly MockLogEntry[];
  readonly clients: readonly MockClient[];
}

export class Mocks {
  readonly #store: ApiCollections;
  readonly #open: (root: string) => OpenCollection;
  readonly #changed: (root: string) => void;
  readonly #running = new Map<string, MockServer>();
  readonly #errors = new Map<string, string>();

  constructor(store: ApiCollections, open: (root: string) => OpenCollection, changed: (root: string) => void) {
    this.#store = store;
    this.#open = open;
    this.#changed = changed;
  }

  state(root: string): MockState {
    const settings = this.#store.mockOf(root);
    return { ...settings, running: this.#running.has(root), url: mockUrl(settings), error: this.#errors.get(root) ?? null };
  }

  activity(root: string): MockActivity {
    const server = this.#running.get(root);
    return { log: server?.log ?? [], clients: server?.clients ?? [] };
  }

  async start(root: string): Promise<MockState> {
    this.stop(root);
    const collection = this.#open(root);
    const { settings } = await collection.get();
    const store = this.#store;
    try {
      const server = await MockServer.start({
        name: settings.name,
        // Read each time, so a changed delay counts from the next call.
        get settings() {
          return store.mockOf(root);
        },
        requests: async () => collection.requestsUnder(await collection.get(), root),
        lookup: async (path) => {
          const scan = await collection.get();
          return lookupIn(collection.scopeOf(scan, path), scan.requests.get(path)?.variables ?? []);
        },
        forwardTo: () => this.#forwardTarget(root),
        recorded: (path) => {
          const last = store.lastAnswer(path);
          return last?.status ? { status: last.status, contentType: last.contentType, body: last.responseText ?? "" } : null;
        },
        changed: () => this.#changed(root),
      });
      this.#running.set(root, server);
    } catch (error) {
      this.#errors.set(root, error instanceof Error ? error.message : String(error));
    }
    return this.state(root);
  }

  async #forwardTarget(root: string): Promise<string | null> {
    const { forwardUnmatched, forwardTo, port } = this.#store.mockOf(root);
    if (!forwardUnmatched || forwardTo.trim() === "") return null;
    const collection = this.#open(root);
    const filled = fillerFor(collection.scopeOf(await collection.get(), root), [])(forwardTo.trim());
    const url = filled.includes("://") ? filled : `https://${filled}`;
    if (!URL.canParse(url)) return null;
    const target = new URL(url);
    // To itself it would never end.
    const self = ["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) && target.port === String(port);
    return self ? null : url;
  }

  stop(root: string): MockState {
    this.#running.get(root)?.stop();
    this.#running.delete(root);
    this.#errors.delete(root);
    return this.state(root);
  }

  /** A server that is running moves to a new port or network at once. */
  async configure(root: string, settings: MockSettings): Promise<MockState> {
    const before = this.#store.mockOf(root);
    this.#store.saveMock(root, settings);
    const moved = before.port !== settings.port || before.lan !== settings.lan;
    return moved && this.#running.has(root) ? this.start(root) : this.state(root);
  }

  clearLog(root: string): void {
    this.#running.get(root)?.clearLog();
  }

  broadcast(root: string, type: string, data: string): number {
    return this.#running.get(root)?.broadcast(type, data) ?? 0;
  }

  /** Where a request really goes: here, when the mock is on and set to answer oren's own. */
  reroute(root: string, url: string): string {
    const settings = this.#store.mockOf(root);
    return settings.routeRequests && this.#running.has(root) ? toMock(url, settings) : url;
  }

  stopAll(): void {
    for (const root of this.#running.keys()) this.stop(root);
  }
}
