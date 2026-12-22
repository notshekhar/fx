import { defaultLoopHost, type LoopHost } from "../../transport.ts";
import { applyLoopEvent, type LoopTurnPart } from "./applyEvent.ts";

/**
 * The highest `session.event` seq applied per session.
 *
 * Kept outside the turn because it outlives one: it is what `session.attach`
 * resumes from, and a client that reattaches has to say where it got to or the
 * server sends nothing. Never cleared when the turn is — the counter is the
 * server's, and rewinding it would replay events already rendered.
 */
const lastSeqs = new Map<string, number>();

/**
 * Host CONNECTIONS whose event stream feeds the live turns (session ids are
 * unique across hosts, so one table serves them all).
 *
 * Keyed by the host object, not its id. A machine dialled over its own socket
 * gets a new host object under the same id on every reconnect — the phone
 * backgrounded, a Wi-Fi change — and remembering ids made the new socket's
 * events vanish: nothing streamed again until the app restarted, and each
 * turn appeared only at its end, when the quiet-turn check re-read history.
 */
const subscribedHosts = new WeakSet<LoopHost>();

/** Feed `host`'s turn events into the live turns. Idempotent per host. */
export function subscribeLiveTurns(host: LoopHost = defaultLoopHost): void {
  if (subscribedHosts.has(host)) return;
  subscribedHosts.add(host);
  host.onEvent((event) => {
    const part = event.part as LoopTurnPart | undefined;
    if (!part || typeof part.type !== "string") return;
    // A team's activity, spend and board change with every tool call and
    // step. Only its membership changes the session list; rebuilding every
    // session row for the rest would cost the sidebar a redraw per tool call.
    if (part.type === "session-status") {
      const notice = part.data as { change?: unknown; teamChange?: unknown } | undefined;
      if (notice?.change === "team" && notice.teamChange !== "members") return;
    }
    // seq 0 is not a turn event (the host-wide `session.status` news).
    if (typeof event.seq === "number" && event.seq > 0) {
      const seen = lastSeqs.get(event.sessionId) ?? 0;
      // Already applied. A second `session.attach` on a socket that is
      // already subscribed replays the ring after the seq it was given —
      // and everything after that seq was ALSO on its way to this client
      // live. Applying both doubled the text: on the phone, a new chat's
      // first reply rendered twice, the second copy with extra words, and
      // because it never matched the transcript it stayed after the turn.
      if (event.seq <= seen) return;
      lastSeqs.set(event.sessionId, event.seq);
    }
    applyLoopEvent(event.sessionId, part);
  });
}

/**
 * The last event seq applied for a session, for `session.attach {afterSeq}`.
 *
 * 0 means "everything you still have": loop keeps a ring of the last events
 * per session and replays what follows the seq it is given, which is how a
 * client that arrives mid-turn learns what has happened so far.
 */
export function lastEventSeq(sessionId: string): number {
  return lastSeqs.get(sessionId) ?? 0;
}

/**
 * Forget the resume point, so the next attach asks for the whole ring again.
 *
 * Called when loop answers an attach with `resync`: the gap was bigger than
 * the ring, so what this client holds cannot be trusted to be contiguous.
 */
export function forgetEventSeq(sessionId: string): void {
  lastSeqs.delete(sessionId);
}

/**
 * Take the host's word for where its event counter is.
 *
 * The counter is per host PROCESS: a restarted `loop serve` numbers from 1
 * again, and a client still holding seq 500 would drop every new event as
 * already applied. `session.attach` answers with the host's current seq; one
 * below what this client holds can only mean the counter started over.
 */
export function syncEventSeq(sessionId: string, hostSeq: number): void {
  const seen = lastSeqs.get(sessionId);
  if (seen !== undefined && hostSeq < seen) lastSeqs.set(sessionId, hostSeq);
}
