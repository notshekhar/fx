import { EnvironmentAuthorizationError, type OrchestrationThreadStreamItem } from "@loop/contracts";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { draftIntent, loopSessionIdFor } from "../dispatch.ts";
import { pinSession } from "../sessionPaging.ts";
import { onLiveTurnChange } from "../liveTurn.ts";
import { defaultLoopHost, type LoopHost } from "../../transport.ts";
import { readTranscript, watchTranscript } from "../../transcript/store.ts";
import { buildThread } from "./buildThread.ts";

/** How long to gather live-turn changes before rebuilding the thread. */
const REBUILD_COALESCE_MS = 80;

type ThreadQueue = Parameters<
  Parameters<typeof Stream.callback<OrchestrationThreadStreamItem, EnvironmentAuthorizationError>>[0]
>[0];

const snapshotItem = (thread: unknown): OrchestrationThreadStreamItem =>
  ({ kind: "snapshot", snapshot: { snapshotSequence: 0, thread } }) as OrchestrationThreadStreamItem;

/**
 * Follow a thread, offering a snapshot to `queue` each time its in-flight turn
 * moves. Returns what stops it.
 */
function followThread(threadId: string, host: LoopHost, queue: ThreadQueue): () => void {
  /**
   * Resolved on every use, never captured: a draft has no loop session until
   * its first turn creates one, and a stream that captured the draft's id
   * watched a session that would never exist.
   */
  const currentSessionId = () => loopSessionIdFor(threadId);
  const emit = snapshotEmitter(host, queue);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let watching: { sessionId: string; stop: () => void } | null = null;

  /**
   * One rebuild per window. The transcript is held locally, so a rebuild
   * is a fold, not a fetch — but a reply streams ~100 deltas a second,
   * and redrawing the whole thread for each would still pin a phone.
   */
  const schedule = () => {
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      emit(currentSessionId());
    }, REBUILD_COALESCE_MS);
  };

  const follow = () => {
    const sessionId = currentSessionId();
    if (watching?.sessionId === sessionId) return;
    watching?.stop();
    watching = null;
    if (draftIntent(sessionId) !== undefined) {
      emit(sessionId);
      return;
    }
    watching = { sessionId, stop: watchTranscript(host, sessionId, schedule) };
    // Already held (another view of the same session): draw it now.
    if (readTranscript(host, sessionId).ready) emit(sessionId);
  };

  // A draft becomes a session when its first turn starts, and that is
  // news only the live-turn tracker hears first.
  const unsubscribe = onLiveTurnChange(() => follow());
  follow();

  // The shell lists a page of sessions; this one is kept in it while open.
  const unpin = pinSession(host.id, currentSessionId());

  return () => {
    if (timer !== null) clearTimeout(timer);
    watching?.stop();
    unsubscribe();
    unpin();
  };
}

/** Offers a session's snapshot, and the "synchronized" marker after the first one. */
function snapshotEmitter(host: LoopHost, queue: ThreadQueue): (sessionId: string) => void {
  let synchronized = false;
  return (sessionId) => {
    const view = draftIntent(sessionId) === undefined ? readTranscript(host, sessionId) : undefined;
    if (view !== undefined && !view.ready) return;
    void Effect.runPromise(buildThread(sessionId, host, view))
      .then((thread) => {
        Queue.offerUnsafe(queue, snapshotItem(thread));
        if (!synchronized) {
          synchronized = true;
          Queue.offerUnsafe(queue, { kind: "synchronized" } as OrchestrationThreadStreamItem);
        }
      })
      .catch(() => undefined);
  };
}

/**
 * The thread as a stream: the transcript, the completion marker the client
 * waits on, then a fresh snapshot each time the in-flight turn moves.
 */
export function threadStream(
  threadId: string,
  host: LoopHost = defaultLoopHost,
): Stream.Stream<OrchestrationThreadStreamItem, EnvironmentAuthorizationError> {
  return Stream.callback<OrchestrationThreadStreamItem, EnvironmentAuthorizationError>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => followThread(threadId, host, queue)),
      (dispose) => Effect.sync(dispose),
    ).pipe(Effect.asVoid),
  );
}
