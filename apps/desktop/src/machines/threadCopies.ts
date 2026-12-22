/**
 * The threads this machine started, or imported, on another one: a copy of
 * each, so they can be listed, searched and read while that machine is off.
 *
 * Each machine's copies live in a database of their own with oren's schema.
 * That keeps them out of this oren's lists and usage totals, lets oren core read
 * them like any thread, and makes forgetting a machine deleting one file.
 */
import { rmSync } from "node:fs";

import { OrenCore } from "../core/index.js";
import { openStore, type Store } from "../store/index.js";
import { copiedUpTo, threadVersions, writeThread, type ThreadCopy } from "../store/threadCopy.js";
import { LinkDownError } from "./link.js";

export interface ThreadCopiesOptions {
  readonly path: string;
  readonly log: (line: string) => void;
}

export class ThreadCopies {
  readonly #options: ThreadCopiesOptions;
  readonly #store: Store;
  readonly #ids: Set<string>;
  #reader: OrenCore | null = null;

  constructor(options: ThreadCopiesOptions) {
    this.#options = options;
    this.#store = openStore(options.path);
    this.#ids = new Set(this.#store.sessions.list({ archived: "all" }).map(({ id }) => id));
  }

  has(sessionId: string): boolean {
    return this.#ids.has(sessionId);
  }

  get ids(): readonly string[] {
    return [...this.#ids];
  }

  /** Each thread's fingerprint, to ask the machine what changed since. */
  versions(): Record<string, string> {
    const versionOf = threadVersions(this.#store.db);
    return Object.fromEntries(this.ids.map((id) => [id, versionOf(id)!]));
  }

  upTo(sessionId: string): number {
    return copiedUpTo(this.#store.db, sessionId);
  }

  /** Returns whether the copy now matches the thread; if not, it has to be fetched whole. */
  write(copy: ThreadCopy): boolean {
    const matches = writeThread(this.#store.db, copy);
    this.#ids.add(String(copy.session["id"]));
    this.#reader = null;
    return matches;
  }

  /** Removes the copy of a thread and of every thread under it. */
  remove(sessionId: string): string[] {
    const removed = this.#store.sessions.children(sessionId).flatMap((child) => this.remove(child.id));
    this.#store.sessions.delete(sessionId);
    this.#ids.delete(sessionId);
    this.#reader = null;
    return [...removed, sessionId];
  }

  /** Answers one of oren core's reading methods from the copies. */
  read(method: string, params: unknown): Promise<unknown> {
    // Core keeps the threads it has read in memory, so a changed copy needs a new one.
    this.#reader ??= this.#openReader();
    return this.#reader.call(method, params);
  }

  /** The last answer the machine gave to a question that isn't about a thread, such as which agents it has. */
  remember(question: string, answer: unknown): void {
    this.#store.settings.set(`answer.${question}`, answer);
  }

  recall(question: string): unknown {
    return this.#store.settings.get(`answer.${question}`);
  }

  close(): void {
    this.#reader = null;
    this.#store.db.close();
  }

  /** Closes and deletes the copies: the machine was removed. */
  destroy(): void {
    this.close();
    for (const suffix of ["", "-wal", "-shm"]) rmSync(`${this.#options.path}${suffix}`, { force: true });
  }

  #openReader(): OrenCore {
    const root = `${this.#options.path}-files`;
    return new OrenCore({
      store: this.#store,
      connect: () => Promise.reject(new LinkDownError("that machine is offline")),
      homeCwd: "/",
      worktreesRoot: root,
      attachmentsRoot: root,
      log: this.#options.log,
    });
  }
}
