/**
 * The sessions oren is holding in memory, and the one path every event takes.
 *
 * `emit` is that path: it numbers the event, folds it into the session's
 * transcript with loop's reducer, and broadcasts it — the same reducer the
 * renderer runs on the same events, so `session.messages` and the live view
 * can never disagree. The transcript is written back to the store message by
 * message: a turn is saved as it grows (at most once a second while it
 * streams) and again the moment it ends. A thread nobody has used for a while
 * is dropped, and loads from the store again when next asked for.
 */
import {
  applyEvent,
  emptyTranscript,
  formatOf,
  type Transcript,
  type TranscriptEvent,
  type TranscriptMessage,
  type TranscriptTodo,
} from "@oren/transcript";

import type { SessionRow, Store } from "../store/index.js";

/** Fills in what a stored thread lacks when it loads (an image a call saved but never reported). */
export type LoadFill = (row: SessionRow, messages: readonly TranscriptMessage[]) => TranscriptMessage[];

/** How long a streaming turn may go unsaved: what a crash can lose, at most. */
const SAVE_EVERY_MS = 1_000;

/**
 * How long an idle thread stays in memory. A long one is ~10 MB of messages
 * and loads again in ~30 ms (measured 2026-12-25), so keeping it buys little.
 */
const KEEP_IDLE_MS = 10 * 60_000;

export interface LiveSession {
  readonly id: string;
  transcript: Transcript;
  /** Last event seq sent. Persisted, so seqs keep rising across restarts. */
  seq: number;
  /** The message objects as last saved: the reducer replaces what it changes. */
  readonly saved: Map<string, TranscriptMessage>;
  saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** When it was last asked for. */
  usedAt: number;
}

export interface LiveSessionsOptions {
  readonly now?: (() => number) | undefined;
  readonly fill?: LoadFill | undefined;
  /** KEEP_IDLE_MS by default. */
  readonly keepIdleMs?: number | undefined;
}

/** `state`: the thread's goal or usage-limit stop changed (thread.state). */
export type SessionChange = "running" | "created" | "renamed" | "archived" | "deleted" | "updated" | "state";

/** Sends a notification to every window. */
export type Broadcast = (method: string, params: unknown) => void;

export class LiveSessions {
  readonly #sessions = new Map<string, LiveSession>();
  readonly #store: Store;
  readonly #broadcast: Broadcast;
  readonly #now: () => number;
  readonly #fill: LoadFill | undefined;
  readonly #keepIdleMs: number;
  #dropTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(store: Store, broadcast: Broadcast, options: LiveSessionsOptions = {}) {
    this.#store = store;
    this.#broadcast = broadcast;
    this.#now = options.now ?? Date.now;
    this.#fill = options.fill;
    this.#keepIdleMs = options.keepIdleMs ?? KEEP_IDLE_MS;
  }

  /** The session, loaded from the store on first use. Throws for one that doesn't exist. */
  get(id: string): LiveSession {
    const live = this.#sessions.get(id) ?? this.#load(id);
    this.#sessions.set(id, live);
    live.usedAt = this.#now();
    this.#scheduleDrop();
    return live;
  }

  running(id: string): boolean {
    return this.#sessions.get(id)?.transcript.running === true;
  }

  emit(id: string, event: TranscriptEvent): void {
    const live = this.get(id);
    live.seq += 1;
    live.transcript = applyEvent(live.transcript, event, this.#now());
    this.#broadcast("session.event", { sessionId: id, seq: live.seq, part: event });
    this.#scheduleSave(live);
  }

  /** `outcome` says how a turn ended: whether it is worth telling the person. */
  status(id: string, change: SessionChange, running?: boolean, outcome?: "done" | "cancelled" | "error"): void {
    this.#broadcast("session.status", {
      sessionId: id,
      change,
      ...(running === undefined ? {} : { running }),
      ...(outcome ? { outcome } : {}),
    });
  }

  /** Writes every message that changed since the last save. */
  save(id: string): void {
    const live = this.#sessions.get(id);
    if (!live) return;
    clearTimeout(live.saveTimer);
    live.saveTimer = undefined;
    for (const message of live.transcript.messages) {
      if (live.saved.get(message.id) === message) continue;
      this.#store.messages.save(id, { id: message.id, role: message.role, format: formatOf(message), body: message });
      live.saved.set(message.id, message);
    }
    this.#store.sessions.setSeq(id, live.seq);
    this.#store.sessions.setTodos(id, live.transcript.todos);
    this.#store.sessions.setContext(id, live.transcript.context ?? null);
    this.#store.sessions.touch(id);
  }

  /** Takes a whole transcript made elsewhere (an imported conversation) as the session's, and saves it. */
  replace(id: string, transcript: Transcript): void {
    this.get(id).transcript = transcript;
    this.save(id);
  }

  /** Drops a deleted session from memory, unsaved changes and all. */
  forget(id: string): void {
    const live = this.#sessions.get(id);
    if (live) clearTimeout(live.saveTimer);
    this.#sessions.delete(id);
  }

  /** Saves everything pending; for shutdown. */
  flush(): void {
    for (const id of this.#sessions.keys()) this.save(id);
  }

  #scheduleDrop(): void {
    if (this.#dropTimer || this.#sessions.size === 0) return;
    this.#dropTimer = setTimeout(() => {
      this.#dropTimer = undefined;
      this.#dropIdle();
      this.#scheduleDrop();
    }, this.#keepIdleMs);
    // Tidying memory must never keep oren running.
    this.#dropTimer.unref?.();
  }

  /** Lets go of the threads the store already has all of: a turn, or a message waiting for one, is only here. */
  #dropIdle(): void {
    const unusedSince = this.#now() - this.#keepIdleMs;
    for (const [id, { transcript, saveTimer, usedAt }] of this.#sessions) {
      const onlyHere = transcript.running || saveTimer !== undefined || (transcript.queued?.length ?? 0) > 0;
      if (!onlyHere && usedAt <= unusedSince) this.#sessions.delete(id);
    }
  }

  #scheduleSave(live: LiveSession): void {
    if (!live.transcript.running) {
      this.save(live.id);
      return;
    }
    live.saveTimer ??= setTimeout(() => this.save(live.id), SAVE_EVERY_MS);
  }

  #load(id: string): LiveSession {
    const row = this.#store.sessions.get(id);
    if (!row) throw new Error(`Unknown sessionId: ${id}`);
    const messages = this.#store.messages.list<TranscriptMessage>(id).map((stored) => stored.body);
    const context = (row.context ?? undefined) as Transcript["context"];
    const stored: Transcript = {
      ...emptyTranscript(),
      // `saved` keeps the stored objects, so what the fill changed is written back on the next save.
      messages: this.#fill ? this.#fill(row, messages) : messages,
      todos: row.todos as TranscriptTodo[],
      ...(context ? { context } : {}),
    };
    // A turn cut off by a quit or crash was saved mid-stream: settle it the
    // way the reducer settles any turn that stopped (open calls interrupted).
    const transcript = applyEvent({ ...stored, running: true }, { type: "session-running", data: { running: false } });
    return {
      id,
      transcript,
      seq: row.seq,
      saved: new Map(messages.map((message) => [message.id, message])),
      saveTimer: undefined,
      usedAt: this.#now(),
    };
  }
}
