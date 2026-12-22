import { contentEvents } from "./contentEvents.ts";
import type { EventData } from "./eventHandlers.ts";
import { promptEvents } from "./promptEvents.ts";
import { subagentEvents } from "./subagentEvents.ts";
import { toolEvents } from "./toolEvents.ts";
import { turnEvents } from "./turnEvents.ts";
import { emptyTurn, notify, turns } from "./turnStore.ts";

/** Shape of one `session.event` notification's `part`. */
export interface LoopTurnPart {
  readonly type: string;
  readonly data?: unknown;
}

/** A Map, so an event named after an Object.prototype member finds no handler. */
const HANDLERS = new Map(
  Object.entries({
    ...contentEvents,
    ...toolEvents,
    ...subagentEvents,
    ...promptEvents,
    ...turnEvents,
  }),
);

/**
 * Events that are the turn itself writing — as opposed to what trails a turn
 * after it ends (recap, usage, the running flag). One of these reaching a
 * turn that has already ended belongs to the NEXT turn.
 */
const TURN_CONTENT_EVENTS: ReadonlySet<string> = new Set([
  "text-delta",
  "reasoning-start",
  "reasoning-delta",
  "tool-input-start",
  "tool-call",
  "hook-message",
  "compact-start",
]);

/**
 * Fold one `session.event` part into the live turn.
 *
 * Exported because it is the whole contract with loop's event stream: the
 * transport calls it for every notification, and a test feeding it the exact
 * wire shape is testing the real path rather than a paraphrase of it.
 */
export function applyLoopEvent(sessionId: string, part: LoopTurnPart): void {
  // A turn this client did not dispatch has no `beginLiveTurn` — one replayed
  // from the server's ring after a reload, one started by a queue drain or
  // another client. Folding its events into the ended turn before it merged
  // consecutive replies into one paragraph that never matched the transcript,
  // so it outlived every turn in it.
  if (TURN_CONTENT_EVENTS.has(part.type) && turns.get(sessionId)?.running === false) {
    turns.set(sessionId, emptyTurn());
  }
  // Not this client's turn to render — just news that the host's list
  // changed (see `session.status` in the transport). A lifecycle change, so
  // the shell rebuilds; nothing in a live turn moves.
  if (part.type === "session-status") {
    notify(sessionId, false, true);
    return;
  }
  HANDLERS.get(part.type)?.(sessionId, part.data as EventData);
}
