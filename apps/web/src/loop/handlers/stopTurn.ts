/** Stopping the running turn, and what happens to the messages it leaves unanswered. */
import { useQueuedTurnsStore } from "../../queuedTurnsStore.ts";
import { defaultLoopHost, type LoopHost } from "../transport.ts";
import { discardQueuedTurns } from "./queuedTurns.ts";
import { loopSessionIdFor } from "./threadBindings.ts";

/**
 * Stop the running turn and send everything queued behind it at once, as one
 * message (the Claude Code terminal's Esc with a queue). Submitting an empty
 * composer while messages wait is how it is asked for.
 */
export async function interruptAndSendQueued(threadId: string, host: LoopHost = defaultLoopHost): Promise<void> {
  await host.call("session.cancel", { sessionId: loopSessionIdFor(threadId), sendQueued: true });
}

/** A message a stop gave back: it left the thread, so the composer has it again. */
export interface TakenBackMessage {
  readonly id: string;
  readonly text: string;
}

/**
 * Stop the running turn. What the agent had not answered — the message itself,
 * and any queued behind it — comes back, oldest first.
 */
export async function stopTurn(threadId: string, host: LoopHost = defaultLoopHost): Promise<readonly TakenBackMessage[]> {
  const sessionId = loopSessionIdFor(threadId);
  const waiting = useQueuedTurnsStore.getState().queue.filter((turn) => turn.sessionId === sessionId);
  discardQueuedTurns(sessionId);
  // A machine running an older oren answers without `takenBack`.
  const { takenBack = [] } = (await host.call("session.cancel", { sessionId, takeBack: true })) as {
    takenBack?: readonly TakenBackMessage[];
  };
  return [...takenBack, ...waiting.map(({ id, text }) => ({ id, text }))];
}
