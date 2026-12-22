/**
 * One other machine, as this oren uses it: the connection, the copies of its
 * threads, and which of the two answers a call.
 *
 * Lists always come from the copies, so a thread shows here only when it was
 * started or imported here. Everything else goes to the machine; while it is
 * offline, what can be read is read from the copies and the rest is refused.
 */
import { EventEmitter } from "node:events";

import type { Notification } from "../core/index.js";
import type { SessionStatus } from "../automation/threads.js";
import type { MachineRow } from "../store/index.js";
import type { ThreadCopy } from "../store/threadCopy.js";
import { LinkDownError, type LinkState, type MachineLink } from "./link.js";
import { MACHINE_METHODS, type EventFrame, type SyncAnswer } from "./protocol.js";
import type { ThreadCopies } from "./threadCopies.js";

/** Lists of threads: answered from the copies even while the machine is online. */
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
const MAKES_THREAD = new Set(["session.create", "session.fork", "session.copy"]);

export interface WorkspaceEvent {
  readonly channel: string;
  readonly payload: unknown;
}

interface MachineEvents {
  /** News about this machine's threads here, in oren core's own shape. */
  readonly notification: [Notification];
  readonly workspace: [WorkspaceEvent];
  readonly state: [LinkState];
}

export class RemoteMachine extends EventEmitter<MachineEvents> {
  readonly #row: MachineRow;
  readonly #link: MachineLink;
  readonly #copies: ThreadCopies;
  readonly #log: (line: string) => void;
  readonly #running = new Set<string>();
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

  has(sessionId: string): boolean {
    return this.#copies.has(sessionId);
  }

  async call(method: string, params: unknown): Promise<unknown> {
    if (LISTS.has(method)) return this.#withRunning(await this.#copies.read(method, params));
    if (method === "session.delete") return this.#removeCopy(sessionIdOf(params)!);
    if (this.#link.state !== "online") return this.#readOffline(method, params);
    try {
      const answer = await this.#link.call(method, params);
      if (REMEMBERED.has(method)) this.#copies.remember(method, answer);
      if (MAKES_THREAD.has(method)) await this.#step(() => this.#copy((answer as { sessionId: string }).sessionId));
      if (method === "session.setChoices") await this.#step(() => this.#copy(sessionIdOf(params)!));
      return answer;
    } catch (error) {
      if (error instanceof LinkDownError) return this.#readOffline(method, params);
      throw error;
    }
  }

  /** Every thread and folder the machine has, not only the ones copied here: for its folder picker and the import page. */
  async browse(method: "session.list" | "session.projects", params: unknown): Promise<unknown> {
    if (this.#link.state !== "online") throw this.#offline();
    return this.#link.call(method, params);
  }

  async deleteThread(sessionId: string): Promise<void> {
    if (this.#link.state !== "online") throw this.#offline();
    await this.#link.call("session.delete", { sessionId });
    this.#removeCopy(sessionId);
  }

  async #readOffline(method: string, params: unknown): Promise<unknown> {
    if (READS.has(method)) return this.#copies.read(method, params);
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
    if (state !== "online") {
      this.#running.clear();
      this.#setState(state);
      return;
    }
    this.#background(() => this.#catchUp());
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
    const { changed, gone, running } = (await this.#link.call(MACHINE_METHODS.sync, { threads: this.#copies.versions() })) as SyncAnswer;
    this.#running.clear();
    for (const id of running) this.#running.add(id);
    for (const id of gone) this.#copies.remove(id);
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
    const known = this.has(sessionId);
    const copy = (await this.#link.call(MACHINE_METHODS.thread, { sessionId, since })) as ThreadCopy | null;
    // Deleted there; or here, while it was on its way, and it must not come back.
    if (!copy || (known && !this.has(sessionId))) return true;
    const matches = this.#copies.write(copy);
    if (!known) this.#follow();
    return matches;
  }

  /** Not waited for: calls arrive in order, so what is asked next is asked by a follower. */
  #follow(): void {
    this.#link.call(MACHINE_METHODS.follow, { sessionIds: this.#copies.ids }).catch((error: unknown) => {
      if (!(error instanceof LinkDownError)) this.#logError(error);
    });
  }

  #heard(frame: EventFrame): void {
    if (frame.event === "workspace") {
      this.emit("workspace", { channel: frame.channel, payload: frame.payload });
      return;
    }
    const { method, params } = frame;
    if (method === "session.status") {
      const status = params as SessionStatus;
      // Asked now, not in its turn: a thread started from here is being copied, and would wait for this.
      const parent = status.change === "created" && !this.has(status.sessionId) ? this.#parentOf(status.sessionId) : undefined;
      this.#background(() => this.#statusChanged(status, parent));
      return;
    }
    const sessionId = sessionIdOf(params);
    if (method === "agents.changed" || (sessionId && this.has(sessionId))) this.emit("notification", { method, params });
  }

  async #statusChanged(status: SessionStatus, parent: Promise<string | undefined> | undefined): Promise<void> {
    const { sessionId } = status;
    if (!this.has(sessionId)) {
      // An agent there may start a subthread of a thread we have: it comes along.
      const parentId = await parent;
      if (!parentId || !this.has(parentId)) return;
    }
    if (status.change === "deleted") this.#copies.remove(sessionId);
    if (status.change === "running") {
      if (status.running) this.#running.add(sessionId);
      else this.#running.delete(sessionId);
    }
    // The news goes out after the copy, so a list read on hearing it is right.
    if (status.change !== "deleted") await this.#copy(sessionId);
    this.emit("notification", { method: "session.status", params: status });
  }

  /** Undefined too when the connection drops: the next catch-up finds the thread. */
  async #parentOf(sessionId: string): Promise<string | undefined> {
    const answer = await this.#link.call("session.get", { sessionId }).catch(() => null);
    const row = answer as { parentId?: string; btw?: { parentId: string } } | null;
    return row?.parentId ?? row?.btw?.parentId;
  }

  #removeCopy(sessionId: string): { ok: true } {
    for (const id of this.#copies.remove(sessionId)) {
      this.emit("notification", { method: "session.status", params: { sessionId: id, change: "deleted" } });
    }
    return { ok: true };
  }

  #withRunning(answer: unknown): unknown {
    const mark = (row: { id?: string }) => (row.id && this.#running.has(row.id) ? { ...row, running: true } : row);
    if (Array.isArray(answer)) return answer.map(mark);
    return answer && typeof answer === "object" ? mark(answer) : answer;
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
