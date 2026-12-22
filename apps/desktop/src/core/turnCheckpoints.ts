/**
 * A checkpoint around every turn (t3code's checkpointing): the thread's
 * folder is snapshotted before the first turn (turn 0) and after each turn
 * (turn n), so a turn's changes are the diff between n-1 and n, and "Edit
 * from here" can put the folder back as it was.
 *
 * Work per thread runs one step at a time: a turn that ends and a held
 * message that starts the next must not capture out of order.
 */
import type { TranscriptMessage } from "@oren/transcript";

import type { Store } from "../store/index.js";
import { captureCheckpoint, changedFiles, checkpointRef, deleteCheckpointRefs, isGitRepository } from "../workspace/checkpoints.js";
import type { LiveSessions } from "./live.js";

/** What the turn runner tells the checkpoints; a fake in tests. */
export interface TurnCheckpointer {
  /** A prompted turn is starting; resolves once the folder before it is saved. */
  begin(sessionId: string): Promise<void>;
  /** That turn ended; the snapshot after it is taken in the background. */
  end(sessionId: string): void;
  /** The turn's prompt was taken back out of the thread, so its checkpoint goes too. */
  takeBack(sessionId: string, userMessageId: string): void;
}

export interface TurnCheckpointDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly now?: () => number;
  readonly log?: (line: string) => void;
}

/** The folder a thread works in: its worktree, else its project. */
export function threadFolder(row: { readonly cwd: string; readonly worktreePath: string | null }): string {
  return row.worktreePath ?? row.cwd;
}

/** Forgets the turns after `turnCount`, and the git refs that held them. */
export async function dropCheckpointsAfter(store: Store, sessionId: string, turnCount: number): Promise<void> {
  const dropped = store.checkpoints.dropAfter(sessionId, turnCount);
  const cwd = dropped[0]?.cwd;
  if (cwd) await deleteCheckpointRefs(cwd, dropped.map((checkpoint) => checkpoint.ref));
}

export class TurnCheckpoints implements TurnCheckpointer {
  readonly #deps: TurnCheckpointDeps;
  readonly #chains = new Map<string, Promise<void>>();
  /** The prompt of each running turn, by thread: what its checkpoint is filed under. */
  readonly #prompts = new Map<string, string>();

  constructor(deps: TurnCheckpointDeps) {
    this.#deps = deps;
  }

  begin(sessionId: string): Promise<void> {
    const prompt = lastUserMessage(this.#deps.live.get(sessionId).transcript.messages);
    if (prompt) this.#prompts.set(sessionId, prompt.id);
    return this.#enqueue(sessionId, () => this.#captureBaseline(sessionId));
  }

  end(sessionId: string): void {
    const prompt = this.#prompts.get(sessionId);
    this.#prompts.delete(sessionId);
    if (prompt) void this.#enqueue(sessionId, () => this.#captureAfter(sessionId, prompt));
  }

  takeBack(sessionId: string, userMessageId: string): void {
    if (this.#prompts.get(sessionId) === userMessageId) this.#prompts.delete(sessionId);
    void this.#enqueue(sessionId, async () => {
      const latest = this.#deps.store.checkpoints.latest(sessionId);
      if (latest?.userMessageId !== userMessageId) return;
      await dropCheckpointsAfter(this.#deps.store, sessionId, latest.turnCount - 1);
    });
  }

  #enqueue(sessionId: string, step: () => Promise<void>): Promise<void> {
    const next = (this.#chains.get(sessionId) ?? Promise.resolve()).then(step).catch((error: unknown) => {
      this.#deps.log?.(`checkpoint for ${sessionId} failed: ${error instanceof Error ? error.message : String(error)}`);
    });
    this.#chains.set(sessionId, next);
    return next;
  }

  /** Turn 0, once: the folder before this thread's agent touched it. */
  async #captureBaseline(sessionId: string): Promise<void> {
    const { sessions, checkpoints } = this.#deps.store;
    if (checkpoints.latest(sessionId)) return;
    const row = sessions.get(sessionId);
    if (!row) return;
    const cwd = threadFolder(row);
    if (!(await isGitRepository(cwd))) return;
    const ref = checkpointRef(sessionId, 0);
    if (!(await captureCheckpoint(cwd, ref))) return;
    checkpoints.save({ sessionId, turnCount: 0, ref, cwd, userMessageId: null, files: [], createdAt: this.#now() });
  }

  async #captureAfter(sessionId: string, userMessageId: string): Promise<void> {
    const { checkpoints } = this.#deps.store;
    const previous = checkpoints.latest(sessionId);
    // No baseline: not a repository, or the thread was deleted mid-turn.
    if (!previous || !this.#deps.store.sessions.get(sessionId)) return;
    const turnCount = previous.turnCount + 1;
    const ref = checkpointRef(sessionId, turnCount);
    if (!(await captureCheckpoint(previous.cwd, ref))) return;
    const files = await changedFiles(previous.cwd, previous.ref, ref);
    checkpoints.save({ sessionId, turnCount, ref, cwd: previous.cwd, userMessageId, files, createdAt: this.#now() });
    // The renderer re-reads the thread on "updated": the turn's changed files appear.
    this.#deps.live.status(sessionId, "updated");
  }

  #now(): number {
    return (this.#deps.now ?? Date.now)();
  }
}

function lastUserMessage(messages: readonly TranscriptMessage[]): TranscriptMessage | undefined {
  return messages.findLast((message) => message.role === "user");
}
