import type { LiveTurn } from "./types.ts";

/**
 * `structural` is false for the pure-delta events — text, reasoning and
 * tool-input — that only extend a block already held here.
 *
 * MEASURED, and this is why the flag exists rather than being inferred: kimi
 * streams one `write` as ~2600 `tool-input-delta` events, and EVERY listener
 * ran on every one of them. The shell's listener rebuilds the whole sidebar
 * (a `session.list` across every project), which a delta cannot possibly have
 * changed — so the renderer spent the entire stream re-listing sessions and
 * froze for 22 seconds at a stretch. A subscriber that only cares about what
 * the conversation IS can now ignore the ones that only change how much of it
 * has been written.
 */
export type Listener = (sessionId: string, structural: boolean, lifecycle: boolean) => void;

/*
 * `lifecycle` is narrower still: true only when what a session list shows can
 * have changed — a turn started or ended, a question opened or closed, or a
 * caller said the session itself changed (rename, archive, delete).
 *
 * MEASURED in the desktop app: the shell listener rebuilt the sidebar on every
 * STRUCTURAL event, and with a few hundred sessions each rebuild invalidated
 * every thread's atom and re-rendered the sidebar — 200–300ms of blocked main
 * thread per tool call. A tool-heavy reply hit that several times a second,
 * which is the typing lag. A tool call changes nothing the sidebar draws.
 */

/** What the session list shows of a turn, to tell a lifecycle change from content. */
const lifecycleShown = new Map<string, string>();
function lifecycleOf(turn: LiveTurn | undefined): string {
  return turn === undefined ? "none" : `${turn.running ? "running" : "ended"}:${turn.ask ? "ask" : ""}:${turn.approvals?.length ?? 0}`;
}
/** Record what is shown now; true when it differs from what was shown before. */
export function lifecycleMoved(sessionId: string): boolean {
  const now = lifecycleOf(turns.get(sessionId));
  const moved = lifecycleShown.get(sessionId) !== now;
  lifecycleShown.set(sessionId, now);
  return moved;
}
export function notify(sessionId: string, structural: boolean, lifecycle: boolean): void {
  for (const listener of listeners) listener(sessionId, structural, lifecycle);
}

export const turns = new Map<string, LiveTurn>();
export const listeners = new Set<Listener>();

export function emptyTurn(): LiveTurn {
  return {
    texts: [],
    thinking: [],
    tools: [],
    compactions: [],
    hooks: [],
    running: true,
    revision: 0,
    historyRevision: 0,
    seq: 0,
    startedAt: new Date().toISOString(),
    lastEventAt: Date.now(),
  };
}

/**
 * How long a streamed delta may wait before listeners hear of it.
 *
 * A model streams 30–60 chunks a second and each notify re-renders the turn —
 * style, layout and markdown for the whole growing message. The turn itself is
 * updated at once (anyone reading it sees every byte); only the notify is
 * coalesced, to at most twenty a second, which still reads as live typing.
 * Anything that is not a delta flushes first, so order is never lost.
 */
const DELTA_NOTIFY_MS = 50;
const pendingDeltaNotify = new Map<string, ReturnType<typeof setTimeout>>();

function flushDeltaNotify(sessionId: string): void {
  const timer = pendingDeltaNotify.get(sessionId);
  if (timer === undefined) return;
  clearTimeout(timer);
  pendingDeltaNotify.delete(sessionId);
  notify(sessionId, false, lifecycleMoved(sessionId));
}

/**
 * Apply a mutation and wake the listeners.
 *
 * `structural` is false for the three delta events that only extend a block
 * already held here — see `LiveTurn.historyRevision`.
 */
export function touch(
  sessionId: string,
  mutate: (turn: LiveTurn) => void,
  structural = true,
): void {
  const existing = turns.get(sessionId) ?? emptyTurn();
  mutate(existing);
  existing.revision += 1;
  existing.lastEventAt = Date.now();
  if (structural) existing.historyRevision += 1;
  turns.set(sessionId, existing);
  if (!structural) {
    if (!pendingDeltaNotify.has(sessionId)) {
      pendingDeltaNotify.set(
        sessionId,
        setTimeout(() => flushDeltaNotify(sessionId), DELTA_NOTIFY_MS),
      );
    }
    return;
  }
  // A structural notify re-reads everything, so it carries any pending delta.
  const pending = pendingDeltaNotify.get(sessionId);
  if (pending !== undefined) {
    clearTimeout(pending);
    pendingDeltaNotify.delete(sessionId);
  }
  notify(sessionId, structural, lifecycleMoved(sessionId));
}

/**
 * Tell the thread stream a session's transcript changed for a reason that is
 * not a turn event.
 *
 * `session.branch` is the case this exists for: moving the leaf rewrites which
 * entries the conversation consists of, and loop broadcasts nothing — it is a
 * client asking for it, not the agent doing something. Without this the tree
 * would move underneath a transcript that kept rendering the old branch.
 */
export function notifyThreadChanged(sessionId: string): void {
  notify(sessionId, true, true);
}
