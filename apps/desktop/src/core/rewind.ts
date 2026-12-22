/**
 * "Edit from here" (t3code's rewind): the thread goes back to how it was
 * after `turnCount` turns. Every message from the next prompt on is dropped,
 * and — when asked — the folder is put back to that turn's checkpoint.
 *
 * ACP agents can't rewind their own conversation, so every agent session of
 * the thread is forgotten: the next turn opens a fresh one, and the handoff
 * (handoff.ts) tells it the conversation that is left — what t3code does for
 * ACP providers.
 */
import type { TranscriptMessage } from "@fx/transcript";

import type { Store } from "../store/index.js";
import { deleteCheckpointRefs, restoreCheckpoint } from "../workspace/checkpoints.js";
import { messageText } from "./conversation.js";
import type { LiveSessions } from "./live.js";
import { threadFolder } from "./turnCheckpoints.js";
import type { Turns } from "./turns.js";

export interface RewindInput {
  readonly sessionId: string;
  /** Turns to keep; the prompt of turn `turnCount + 1` and everything after it go. */
  readonly turnCount: number;
  /** Also put the folder back to the checkpoint after turn `turnCount`. */
  readonly restoreFiles: boolean;
}

export interface RewindResult {
  /** The prompt that was cut, for the composer to offer again. */
  readonly text: string;
  readonly restoredFiles: boolean;
}

export interface RewindDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly turns: Pick<Turns, "running" | "forget">;
}

export async function rewindThread(deps: RewindDeps, input: RewindInput): Promise<RewindResult> {
  const { store, live } = deps;
  const row = store.sessions.get(input.sessionId);
  if (!row) throw new Error(`Unknown sessionId: ${input.sessionId}`);
  if (deps.turns.running(input.sessionId)) throw new Error("Stop the running turn before editing from here");
  const cutTurn = store.checkpoints.get(input.sessionId, input.turnCount + 1);
  const messages = live.get(input.sessionId).transcript.messages;
  const cut = cutTurn?.userMessageId ? messages.findIndex((message) => message.id === cutTurn.userMessageId) : -1;
  if (cut === -1) throw new Error(`Turn ${input.turnCount + 1} of this thread has no prompt to edit from`);
  if (input.restoreFiles) await restoreFolder(deps, input.sessionId, input.turnCount);
  truncate(deps, input.sessionId, messages, cut);
  await dropCheckpointsAfter(store, input.sessionId, input.turnCount);
  forgetAgentSessions(deps, input.sessionId);
  live.status(input.sessionId, "updated");
  return { text: messageText(messages[cut]!), restoredFiles: input.restoreFiles };
}

/**
 * Puts the folder back. Only when no other active thread works in it: the
 * rewind would otherwise undo that thread's work too (t3code offers this for
 * worktree threads for the same reason).
 */
async function restoreFolder(deps: RewindDeps, sessionId: string, turnCount: number): Promise<void> {
  const { store } = deps;
  const target = store.checkpoints.get(sessionId, turnCount);
  if (!target) throw new Error(`There is no checkpoint after turn ${turnCount} to restore`);
  const row = store.sessions.get(sessionId)!;
  const folder = threadFolder(row);
  const sharing = store.sessions
    .list()
    .filter((other) => other.id !== sessionId && threadFolder(other) === folder);
  if (sharing.length > 0) {
    throw new Error("Another thread works in this folder; give the thread its own worktree to revert files too");
  }
  if (!(await restoreCheckpoint(target.cwd, target.ref))) throw new Error("The checkpoint could not be read from git");
}

function truncate(deps: RewindDeps, sessionId: string, messages: readonly TranscriptMessage[], cut: number): void {
  const live = deps.live.get(sessionId);
  deps.store.messages.delete(sessionId, messages.slice(cut).map((message) => message.id));
  // The next turn opens a new agent session, so the old one's context reading no longer holds.
  deps.live.replace(sessionId, { ...live.transcript, messages: messages.slice(0, cut), running: false, context: undefined });
}

async function dropCheckpointsAfter(store: Store, sessionId: string, turnCount: number): Promise<void> {
  const dropped = store.checkpoints.dropAfter(sessionId, turnCount);
  const cwd = dropped[0]?.cwd;
  if (cwd) await deleteCheckpointRefs(cwd, dropped.map((checkpoint) => checkpoint.ref));
}

function forgetAgentSessions(deps: RewindDeps, sessionId: string): void {
  deps.store.agentSessions.forgetAll(sessionId);
  deps.store.sessions.clearAcpSession(sessionId);
  deps.turns.forget(sessionId);
}
