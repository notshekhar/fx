import { defaultLoopHost, type LoopHost } from "../../transport.ts";
import { subscribeLiveTurns } from "./hostEvents.ts";
import { closeTurn } from "./turnBlocks.ts";
import {
  emptyTurn,
  lifecycleMoved,
  type Listener,
  listeners,
  notify,
  touch,
  turns,
} from "./turnStore.ts";
import type { LiveTurn } from "./types.ts";

/**
 * How long a running turn may say nothing before its liveness is doubted.
 *
 * Generous on purpose: a model with a slow first token, a long `bash`, or a
 * subagent working says nothing for a while and is perfectly alive. Being slow
 * costs one extra `session.open` here, so the only thing a long window buys is
 * a longer wait before a genuinely lost turn clears.
 */
const QUIET_MS = 6_000;

/** No event for a while — either deep in thought, or the end was lost. */
export function liveTurnIsQuiet(turn: LiveTurn, now = Date.now()): boolean {
  return now - turn.lastEventAt >= QUIET_MS;
}

/**
 * End a turn because loop says it is no longer running.
 *
 * A "not running" answer racing a send is routine, so this is only ever called
 * after the turn has gone quiet, which is what makes the answer trustworthy — a
 * send that has not registered yet has not been silent for six seconds.
 */
export function endLiveTurn(sessionId: string): void {
  const turn = turns.get(sessionId);
  if (!turn?.running) return;
  touch(sessionId, closeTurn);
}

/**
 * The other answer to the same question: loop says this turn IS still running.
 *
 * Restarts the quiet clock, which is what keeps a genuinely silent turn — a ten
 * minute `bash`, a subagent working — from re-reading the whole transcript
 * every few seconds for as long as it lasts. Deliberately does NOT notify:
 * nothing about the conversation changed, and waking the listeners would be
 * the rebuild this is avoiding.
 */
export function confirmLiveTurnRunning(sessionId: string): void {
  const turn = turns.get(sessionId);
  if (!turn?.running) return;
  turn.lastEventAt = Date.now();
}

/** For each speculative turn a send opened: the turn it displaced. */
const displacedBy = new WeakMap<LiveTurn, LiveTurn | undefined>();
/** Speculative turns whose send loop refused — never worth restoring. */
const abandoned = new WeakSet<LiveTurn>();

/**
 * Start a fresh live turn — called when a turn is dispatched, before the
 * call, so a delta that beats the reply has somewhere to land. Returns the
 * turn so a refused send can take back exactly this one (abandonLiveTurn).
 */
export function beginLiveTurn(sessionId: string, host: LoopHost = defaultLoopHost): LiveTurn {
  subscribeLiveTurns(host);
  const created = emptyTurn();
  displacedBy.set(created, turns.get(sessionId));
  turns.set(sessionId, created);
  lifecycleMoved(sessionId);
  notify(sessionId, true, true);
  return created;
}

/**
 * Undo a `beginLiveTurn` whose send loop refused.
 *
 * Only while that turn still holds the slot. Queued messages put several
 * sends in flight at once — a drain, a retry, Esc's send-now — and a refused
 * one that blindly restored what IT displaced would overwrite the turn a newer
 * accepted send had just opened: that turn's reply then streamed into the
 * previous turn's open paragraph, and the merged text never matched the
 * transcript, so it stayed on screen after every turn had ended.
 */
export function abandonLiveTurn(sessionId: string, turn: LiveTurn): void {
  abandoned.add(turn);
  if (turns.get(sessionId) !== turn) return;
  let back = displacedBy.get(turn);
  while (back !== undefined && abandoned.has(back)) back = displacedBy.get(back);
  restoreLiveTurn(sessionId, back);
}

/** The live turn for a session, if one has been seen. */
export function readLiveTurn(sessionId: string): LiveTurn | undefined {
  subscribeLiveTurns();
  return turns.get(sessionId);
}

/**
 * Put back the turn a `beginLiveTurn` displaced.
 *
 * A send has to open its buffer before the call, or a delta that beats the
 * response is lost — but loop can still refuse the send, and when it refuses
 * because a turn is already running, the buffer just wiped belongs to that
 * turn. Restoring it means a message queued mid-stream costs the reply
 * on screen nothing; without it the response blanks for a frame and resumes
 * halfway through.
 *
 * `undefined` restores "no live turn", which is what a refused send against a
 * session this client had never dispatched for should leave behind.
 */
export function restoreLiveTurn(sessionId: string, turn: LiveTurn | undefined): void {
  if (turn === undefined) turns.delete(sessionId);
  else turns.set(sessionId, turn);
  lifecycleMoved(sessionId);
  notify(sessionId, true, true);
}

/**
 * Drop the live turn once the transcript contains it. Called after a history
 * read that already includes the finished turn.
 */
export function clearLiveTurn(sessionId: string): void {
  turns.delete(sessionId);
}

/** Notified whenever any live turn changes. Returns an unsubscribe. */
export function onLiveTurnChange(listener: Listener): () => void {
  subscribeLiveTurns();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
