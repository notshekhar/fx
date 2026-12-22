/**
 * Where a message typed mid-stream goes.
 *
 * loop takes one turn at a time and says so: `session.send` against a busy
 * session throws `already has a turn running (cancel it first)`. Nothing above
 * this file handled that, so hitting Enter mid-stream put an error on the
 * thread and handed the text back to the composer — the send simply did not
 * happen. There is nowhere else to fix it: loop has no queue of its own, and
 * the composer cannot know a send will be refused until it has been.
 *
 * The queue itself lives in `queuedTurnsStore`, not here, because it is
 * something the user looks at and takes back — the strip above the composer is
 * rendered straight off it. This file owns only the *policy*: when to queue,
 * when to drain, and what a refusal on the way out means.
 */
import { onLiveTurnChange, readLiveTurn } from "./liveTurn.ts";
import { useQueuedTurnsStore, type QueuedTurn } from "../../queuedTurnsStore.ts";


/** Sessions whose queue is being drained, so a burst of events cannot double-send. */
const draining = new Set<string>();

let watchingTurnEnds = false;

/**
 * loop's own answer to "is this session busy", and the only one worth trusting.
 *
 * The tempting shortcut is to ask the live turn in `liveTurn.ts` whether it is
 * still running and queue without trying. It is wrong in the direction that
 * hurts: that flag is only closed by a `finish`/`error` event reaching this
 * client, so a turn that ended while the app was reloading — or one this
 * client never dispatched — leaves it stuck at `true` forever, and every
 * message after it would queue behind a turn that finished hours ago. Asking
 * loop costs one refused call and cannot get stuck.
 */
export function isTurnAlreadyRunning(error: unknown): boolean {
  return /already has a turn running/i.test(
    error instanceof Error ? error.message : String(error),
  );
}

export function queueTurn(turn: QueuedTurn): void {
  watchTurnEnds();
  useQueuedTurnsStore.getState().enqueue(turn);
}

export function discardQueuedTurns(sessionId: string): void {
  useQueuedTurnsStore.getState().clearSession(sessionId);
}

/**
 * Send a queued message NOW, interrupting whatever is running.
 *
 * The terminal has always had this: Esc stops the turn, and what you typed
 * while it worked goes next. The app could only wait — a message sat behind a
 * turn you had already decided was going the wrong way, and the only way to
 * act on that was Stop, which threw the message away with it.
 *
 * Taken out of the queue FIRST, deliberately: `thread.turn.interrupt`
 * discards everything still waiting on the session, so a message left in the
 * queue while we cancel would be destroyed by the very cancel meant to make
 * room for it.
 *
 * A failed send puts it back at the front rather than losing it — the turn may
 * not have finished cancelling yet, and the drain that runs on the real end
 * will pick it up.
 */
export async function sendQueuedTurnNow(id: string): Promise<void> {
  const turn = useQueuedTurnsStore.getState().take(id);
  if (!turn) return;
  try {
    await turn.interrupt();
    await turn.send();
  } catch (error) {
    useQueuedTurnsStore.getState().requeueFirst(turn);
    console.warn("A queued message could not be sent early.", {
      operation: "send-queued-turn-now",
      sessionId: turn.sessionId,
      error,
    });
  }
}

function watchTurnEnds(): void {
  if (watchingTurnEnds) return;
  watchingTurnEnds = true;
  onLiveTurnChange((sessionId) => {
    void drainQueuedTurns(sessionId);
  });
}

/**
 * Send the next queued turn once the running one has ended.
 *
 * One per drain, not the whole queue: the send starts a new turn, so the rest
 * have to wait for its own end — which arrives here as another change event.
 *
 * The live turn's running flag gates this rather than deciding it. Every
 * change event would otherwise be a refused `session.send` at delta rate, and
 * a flag that is stale in the stuck-at-running direction costs nothing here:
 * the turn whose refusal put this message on the queue is the one whose end
 * clears it.
 *
 * A refusal on the way out means the turn had not really ended, so the message
 * goes back at the front and waits for the next one. Any other failure drops
 * it with a warning — retrying it after every future turn would be worse than
 * losing it once, loudly.
 */
async function drainQueuedTurns(sessionId: string): Promise<void> {
  if (draining.has(sessionId)) return;
  if (readLiveTurn(sessionId)?.running === true) return;

  const queued = useQueuedTurnsStore.getState().takeNext(sessionId);
  if (!queued) return;

  draining.add(sessionId);
  try {
    await queued.send();
  } catch (error) {
    if (isTurnAlreadyRunning(error)) {
      useQueuedTurnsStore.getState().requeueFirst(queued);
      return;
    }
    console.warn("A queued message could not be sent.", {
      operation: "drain-queued-turn",
      sessionId,
      error,
    });
  } finally {
    draining.delete(sessionId);
  }
}
