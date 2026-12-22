/** Which loop session a thread id of this client stands for. */

/**
 * client threadId -> loop sessionId, for threads this client created.
 *
 * **Persisted, and it has to be.** The composer mints its own thread id before
 * loop exists as a session, so a thread created in the app lives at
 * `/primary/<uuid>` while loop knows it by a ULID. Held only in memory, that
 * mapping died with the process: after a restart the shell reported loop's
 * ULID, the open URL matched nothing, and the thread page came up empty — the
 * terminal silently doing nothing was just the first symptom.
 *
 * Bounded because it is unbounded otherwise: one entry per thread ever created
 * in this app, forever. The oldest are dropped first, and losing one only
 * costs a stale URL, which is where this started.
 */
const BINDINGS_STORAGE_KEY = "loop:thread-bindings";
/** How many threads each remembered table keeps; the oldest go first. */
export const MAX_BINDINGS = 500;

function loadBindings(): Map<string, string> {
  try {
    const raw = globalThis.localStorage?.getItem(BINDINGS_STORAGE_KEY);
    if (!raw) return new Map();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Map();
    return new Map(
      parsed.filter(
        (entry): entry is [string, string] =>
          Array.isArray(entry) &&
          entry.length === 2 &&
          typeof entry[0] === "string" &&
          typeof entry[1] === "string",
      ),
    );
  } catch {
    // A malformed or unavailable store must not stop the app from starting.
    return new Map();
  }
}

const bindings = loadBindings();

function saveBindings(): void {
  try {
    while (bindings.size > MAX_BINDINGS) {
      const oldest = bindings.keys().next();
      if (oldest.done) break;
      bindings.delete(oldest.value);
    }
    globalThis.localStorage?.setItem(BINDINGS_STORAGE_KEY, JSON.stringify([...bindings]));
  } catch {
    // Storage full or unavailable: the mapping still works this run.
  }
}

/** The loop session behind a thread id. Identity for anything from the shell. */
export function loopSessionIdFor(threadId: string): string {
  return bindings.get(threadId) ?? threadId;
}

export function isBound(threadId: string): boolean {
  return bindings.has(threadId);
}

export function bindThread(threadId: string, sessionId: string): void {
  bindings.set(threadId, sessionId);
  saveBindings();
}

/** Drop a deleted thread's binding so nothing points at a gone session. */
export function unbindThread(threadId: string): void {
  if (bindings.delete(threadId)) saveBindings();
}

/**
 * The reverse: the id the client knows a session by.
 *
 * This is what lets a draft finish becoming a thread. The draft route watches
 * the shell for a thread whose id matches the draft's own client-generated id,
 * and navigates when it appears. loop names the session something else
 * entirely, so a shell that reported loop's id would never satisfy that match
 * — the composer would sit on "Working" forever while the turn completed
 * perfectly well underneath.
 */
export function clientThreadIdFor(loopSessionId: string): string {
  for (const [threadId, sessionId] of bindings) {
    if (sessionId === loopSessionId) return threadId;
  }
  return loopSessionId;
}
