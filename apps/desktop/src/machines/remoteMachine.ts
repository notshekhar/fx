/**
 * One other machine, as this oren uses it: the connection, the copies of its
 * threads, and which of the two answers a call.
 *
 * While the machine is online every call goes to it, so the window shows its
 * threads as they are there. A thread opened or started from here is copied
 * too and followed from then on; while the machine is offline, those copies
 * are what is listed and read, and the rest is refused.
 */
import { EventEmitter } from "node:events";

import type { Notification } from "../core/index.js";
import type { SessionStatus } from "../automation/threads.js";
import type { MachineRow } from "../store/index.js";
import type { ThreadCopy } from "../store/threadCopy.js";
import { LinkDownError, type LinkState, type MachineLink } from "./link.js";
import { sendFiles } from "./fileTransfer.js";
import { MACHINE_METHODS, type EventFrame, type SyncAnswer } from "./protocol.js";
import type { ThreadCopies } from "./threadCopies.js";

/** Lists of threads: the copied ones while the machine is offline. */
const LISTS = new Set(["session.list", "session.projects", "session.get"]);
/** Reading a thread, which its copy can answer while the machine is offline. */
const READS = new Set([
  "session.messages",
  "session.attach",
  "session.detach",
  "session.branches",
  "session.shells",
  "thread.state",
  "artifact.list",
  "usage.session",
]);
/** Questions whose last answer still serves while the machine is offline. */
const REMEMBERED = new Set(["hello", "server.info", "catalog.list", "auth.status"]);
/** Threads fetched at once when catching up: one at a time, each would wait out the whole trip there and back. */
const CATCH_UP_AT_ONCE = 32;
/** Calls whose answer names a thread made for this machine. */
const MAKES_THREAD = new Set(["session.create", "session.fork", "thread.unpack"]);
const THREAD_NEWS = new Set(["session.event", "session.status"]);
/** Only for the machine's own window. All its other news is passed on, for the pages open on it. */
const WINDOW_NEWS = new Set(["keybindings.changed", "clientSettings.apply", "machines.changed"]);
/** Calls the window makes to show a thread's conversation. */
const OPENS_THREAD = new Set(["session.attach", "session.messages"]);

export interface WorkspaceEvent {
  readonly channel: string;
  readonly payload: unknown;
}

interface MachineEvents {
  /** News about the machine's threads, in oren core's own shape. */
  readonly notification: [Notification];
  readonly workspace: [WorkspaceEvent];
  readonly state: [LinkState];
}

export class RemoteMachine extends EventEmitter<MachineEvents> {
  #row: MachineRow;
  readonly #link: MachineLink;
  readonly #copies: ThreadCopies;
  readonly #log: (line: string) => void;
  /** Threads the machine has told of, copied or not: a call may name one without saying where it runs. */
  readonly #known = new Set<string>();
  /** Opened here and still on their way into the copies. */
  readonly #opening = new Set<string>();
  #state: LinkState;
  /** Copying happens one step at a time, so a thread's news goes out in the order it came in. */
  #steps: Promise<unknown> = Promise.resolve();

  constructor(row: MachineRow, link: MachineLink, copies: ThreadCopies, log: (line: string) => void) {
    super();
    this.#row = row;
    this.#link = link;
    this.#copies = copies;
    this.#log = log;
    this.#state = link.state;
    link.on("state", (state) => this.#linkChanged(state));
    link.on("event", (frame) => this.#heard(frame));
  }

  get id(): string {
    return this.#row.id;
  }

  get name(): string {
    return this.#row.name;
  }

  get host(): string {
    return this.#row.host;
  }

  /** `online` once the copies have caught up, so a list drawn on it is complete. */
  get state(): LinkState {
    return this.#state;
  }

  start(): void {
    this.#link.start();
  }

  stop(): void {
    this.#link.stop();
  }

  /** This machine woke, or the person came back to it: see at once whether the other is there. */
  wake(): void {
    this.#link.wake();
  }

  /** The person asked to try again now. */
  reconnect(): void {
    this.#link.reconnect();
  }

  /** It has another name on the tailnet now: dials it there. */
  moveTo(host: string): void {
    this.#row = { ...this.#row, host };
    this.#link.wake();
  }

  async close(): Promise<void> {
    this.#link.stop();
    await this.#steps;
    this.#copies.close();
  }

  /** Forgets the machine: its copies go too. The threads themselves stay there. */
  async forget(): Promise<void> {
    this.#link.stop();
    await this.#steps;
    this.#copies.destroy();
  }

  /** Whether the thread runs on that machine. */
  has(sessionId: string): boolean {
    return this.#known.has(sessionId) || this.#copies.has(sessionId);
  }

  /** Whether the person has opened or started the thread from here. */
  follows(sessionId: string): boolean {
    return this.#opening.has(sessionId) || this.#copies.has(sessionId);
  }

  async call(method: string, params: unknown): Promise<unknown> {
    if (this.#link.state !== "online") return this.#readOffline(method, params);
    const sessionId = sessionIdOf(params);
    // Before the call itself, so nothing the thread says after the answer is missed.
    if (OPENS_THREAD.has(method) && sessionId) this.#open(sessionId);
    try {
      const answer = await this.#link.call(method, params);
      await this.#answered(method, sessionId, answer);
      return answer;
    } catch (error) {
      if (error instanceof LinkDownError) return this.#readOffline(method, params);
      throw error;
    }
  }

  /** Copies files from this machine to that one; resolves with their paths there. */
  async sendFiles(paths: readonly string[]): Promise<string[]> {
    if (this.#link.state !== "online") throw this.#offline();
    try {
      return await sendFiles(paths, this.name, (chunk) => this.#link.call(MACHINE_METHODS.receiveFile, chunk));
    } catch (error) {
      throw error instanceof LinkDownError ? this.#offline() : error;
    }
  }

  /** What an answer means for the copies and for which threads are known to run there. */
  async #answered(method: string, sessionId: string | undefined, answer: unknown): Promise<void> {
    if (REMEMBERED.has(method)) this.#copies.remember(method, answer);
    if (method === "session.list") for (const { id } of answer as { id: string }[]) this.#known.add(id);
    if (MAKES_THREAD.has(method)) await this.#step(() => this.#copy((answer as { sessionId: string }).sessionId));
    if (!sessionId) return;
    if (method === "session.setChoices" && this.#copies.has(sessionId)) await this.#step(() => this.#copy(sessionId));
    if (method === "session.delete") this.#forgetThread(sessionId);
  }

  /** Follows a thread from the moment it is opened here, and copies it in the background. */
  #open(sessionId: string): void {
    if (this.follows(sessionId)) return;
    this.#known.add(sessionId);
    this.#opening.add(sessionId);
    this.#follow();
    this.#background(async () => {
      try {
        await this.#copy(sessionId);
      } finally {
        this.#opening.delete(sessionId);
      }
    });
  }

  async #readOffline(method: string, params: unknown): Promise<unknown> {
    const sessionId = sessionIdOf(params);
    const readable = LISTS.has(method) || (READS.has(method) && (!sessionId || this.#copies.has(sessionId)));
    if (readable) return this.#copies.read(method, params);
    const remembered = REMEMBERED.has(method) ? this.#copies.recall(method) : undefined;
    if (remembered !== undefined) return remembered;
    throw this.#offline();
  }

  #offline(): Error {
    if (this.#link.state === "refused") return new Error(`${this.name} no longer allows this machine. Pair with it again.`);
    if (this.#link.state === "outdated") return new Error(`${this.name} runs another version of oren. Update oren on both machines.`);
    return new Error(`${this.name} is offline`);
  }

  #linkChanged(state: LinkState): void {
    if (state === "online") this.#background(() => this.#catchUp());
    else this.#setState(state);
  }

  async #catchUp(): Promise<void> {
    // Before asking what changed, so nothing that happens meanwhile is missed.
    this.#follow();
    try {
      await this.#copyMissed();
    } catch (error) {
      if (error instanceof LinkDownError) throw error;
      // The machine is there and can be worked on, though its lists here may be behind.
      this.#logError(error);
    }
    if (this.#link.state === "online") this.#setState("online");
  }

  /** Brings the copies up to what happened there while the two were apart. */
  async #copyMissed(): Promise<void> {
    const { changed, gone } = (await this.#link.call(MACHINE_METHODS.sync, { threads: this.#copies.versions() })) as SyncAnswer;
    for (const id of gone) this.#forgetThread(id);
    const waiting = [...changed];
    const copyNext = async (): Promise<void> => {
      for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) await this.#copy(id);
    };
    await Promise.all(Array.from({ length: CATCH_UP_AT_ONCE }, copyNext));
  }

  /** Brings one thread's copy up to date; a thread new here is followed from then on. */
  async #copy(sessionId: string): Promise<void> {
    const matches = await this.#fetch(sessionId, this.#copies.upTo(sessionId));
    if (!matches) await this.#fetch(sessionId);
  }

  /** Saves what changed in a thread after `since`, or all of it. Returns whether the copy matches it now. */
  async #fetch(sessionId: string, since?: number): Promise<boolean> {
    const known = this.#copies.has(sessionId);
    const copy = (await this.#link.call(MACHINE_METHODS.thread, { sessionId, since })) as ThreadCopy | null;
    // Deleted there; or here, while it was on its way, and it must not come back.
    if (!copy || (known && !this.#copies.has(sessionId))) return true;
    const matches = this.#copies.write(copy);
    if (!known) this.#follow();
    return matches;
  }

  /** Not waited for: calls arrive in order, so what is asked next is asked by a follower. */
  #follow(): void {
    const sessionIds = [...new Set([...this.#copies.ids, ...this.#opening])];
    this.#link.call(MACHINE_METHODS.follow, { sessionIds }).catch((error: unknown) => {
      if (!(error instanceof LinkDownError)) this.#logError(error);
    });
  }

  #heard(frame: EventFrame): void {
    if (frame.event === "workspace") {
      this.emit("workspace", { channel: frame.channel, payload: frame.payload });
      return;
    }
    const { method, params } = frame;
    if (!THREAD_NEWS.has(method)) {
      if (!WINDOW_NEWS.has(method)) this.emit("notification", { method, params });
      return;
    }
    const sessionId = sessionIdOf(params);
    if (!sessionId) return;
    this.#known.add(sessionId);
    if (method === "session.status") this.#statusChanged(params as SessionStatus);
    else this.emit("notification", { method, params });
  }

  #statusChanged(status: SessionStatus): void {
    const { sessionId, change } = status;
    const tell = () => this.emit("notification", { method: "session.status", params: status });
    if (change === "deleted") {
      this.#background(async () => {
        this.#forgetThread(sessionId);
        tell();
      });
      return;
    }
    if (!this.#copies.has(sessionId)) {
      // An agent there may start a subthread of a thread copied here: it comes along.
      if (change === "created") this.#copySubthread(sessionId);
      tell();
      return;
    }
    // The news goes out after the copy, so a copy read on hearing it is right.
    this.#background(async () => {
      await this.#copy(sessionId);
      tell();
    });
  }

  #copySubthread(sessionId: string): void {
    // Asked now, not in its turn: a thread started from here is being copied, and would wait for this.
    const parent = this.#parentOf(sessionId);
    this.#background(async () => {
      const parentId = await parent;
      if (parentId && this.#copies.has(parentId)) await this.#copy(sessionId);
    });
  }

  /** Undefined too when the connection drops: the next catch-up finds the thread. */
  async #parentOf(sessionId: string): Promise<string | undefined> {
    const answer = await this.#link.call("session.get", { sessionId }).catch(() => null);
    const row = answer as { parentId?: string; btw?: { parentId: string } } | null;
    return row?.parentId ?? row?.btw?.parentId;
  }

  /** The thread is gone there, and the threads under it with it. */
  #forgetThread(sessionId: string): void {
    for (const id of this.#copies.has(sessionId) ? this.#copies.remove(sessionId) : [sessionId]) this.#known.delete(id);
  }

  #setState(state: LinkState): void {
    if (this.#state === state) return;
    this.#state = state;
    this.emit("state", state);
  }

  /** Runs after the steps before it. A step the connection dropped under is made up by the next catch-up. */
  #step(work: () => Promise<void>): Promise<void> {
    const step = this.#steps.then(work).catch((error: unknown) => {
      if (!(error instanceof LinkDownError)) throw error;
    });
    this.#steps = step.catch(() => undefined);
    return step;
  }

  /** A step nobody waits for: what goes wrong in it is logged. */
  #background(work: () => Promise<void>): void {
    this.#step(work).catch((error: unknown) => this.#logError(error));
  }

  #logError(error: unknown): void {
    this.#log(`[${this.name}] ${error instanceof Error ? error.message : String(error)}`);
  }
}

function sessionIdOf(params: unknown): string | undefined {
  const id = (params as { sessionId?: unknown } | null | undefined)?.sessionId;
  return typeof id === "string" ? id : undefined;
}
