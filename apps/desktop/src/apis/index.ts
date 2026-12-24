/**
 * API collections: requests kept as files in a folder, sent, scripted, tested
 * and mocked from the API panel. The files are Ping's (and Bruno's
 * OpenCollection), so one collection works in all of them.
 */
import type { MockState, RunProgress, StreamEvent } from "@oren/api-client";

import type { ApiCollections } from "../store/index.js";
import type { Trash } from "./collectionEdits.js";
import { Collections } from "./collections.js";
import { Mocks } from "./mocks.js";
import { whyKept } from "./removals.js";
import { ScriptRunner } from "./scripts.js";
import { Sender } from "./sender.js";
import { Sockets, type SocketEvent } from "./sockets.js";

/** What the panel hears while it is open. */
export type ApiNews =
  | { readonly kind: "collections"; readonly project: string }
  | { readonly kind: "changed"; readonly root: string }
  | { readonly kind: "mock"; readonly root: string }
  | { readonly kind: "stream"; readonly runId: string; readonly events: readonly StreamEvent[] }
  | ({ readonly kind: "progress" } & RunProgress)
  | ({ readonly kind: "socket" } & SocketEvent);

export interface ApisOptions {
  readonly store: ApiCollections;
  readonly notify: (news: ApiNews) => void;
  /** The bundled scriptWorker.ts; without it requests with scripts can't be sent. */
  readonly scriptWorker?: string | undefined;
  readonly trash?: Trash | undefined;
  readonly home?: string | undefined;
}

export class Apis {
  readonly collections: Collections;
  readonly mocks: Mocks;
  readonly sender: Sender;
  readonly sockets: Sockets;
  readonly #scripts: ScriptRunner;
  readonly store: ApiCollections;
  readonly #trash: Trash;

  constructor(options: ApisOptions) {
    const { store, notify, trash = () => Promise.reject(new Error("Files can't be deleted here.")), home } = options;
    this.store = store;
    this.#trash = trash;
    this.#scripts = new ScriptRunner(options.scriptWorker);
    this.collections = new Collections({
      store,
      trash,
      mockState: (root): MockState => this.mocks.state(root),
      listed: (project) => notify({ kind: "collections", project }),
      changed: (root) => notify({ kind: "changed", root }),
      ...(home ? { home } : {}),
    });
    const open = (root: string) => this.collections.get(root).collection;
    this.mocks = new Mocks(store, open, (root) => notify({ kind: "mock", root }));
    const reroute = (root: string, url: string) => this.mocks.reroute(root, url);
    this.sender = new Sender({
      store,
      open: (root) => this.collections.get(root),
      scripts: this.#scripts,
      reroute,
      onEvents: (runId, events) => notify({ kind: "stream", runId, events }),
      onProgress: (progress) => notify({ kind: "progress", ...progress }),
    });
    this.sockets = new Sockets({ open, reroute, tell: (event) => notify({ kind: "socket", ...event }) });
  }

  /** Takes a collection off a project; with no project left, its mock stops too. */
  closeCollection(project: string, root: string): void {
    if (!this.collections.close(project, root)) this.mocks.stop(root);
  }

  /** Deletes a collection, or only takes it off the project when its files aren't only the project's collection: answers why. */
  async deleteCollection(project: string, root: string): Promise<string | null> {
    const { collection } = this.collections.get(root);
    const kept = this.store.isShared(root) ? "another project has it open too" : await whyKept(collection, project);
    if (kept === null) {
      const { environments } = await collection.get();
      await this.#trash(root);
      for (const { path } of environments) this.store.forgetSecrets(path);
    }
    this.closeCollection(project, root);
    return kept;
  }

  close(): void {
    this.sender.cancelAll();
    this.sockets.closeAll();
    this.mocks.stopAll();
    this.collections.closeAll();
    this.#scripts.close();
  }
}
