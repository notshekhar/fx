/**
 * Pinning a thread to the top of the sidebar (oren core's `session.pin`).
 *
 * Sent to the default host, like a fork: pinning is oren's own, and a paired
 * loop machine has no such method.
 */
import { notifyThreadChanged } from "./handlers/liveTurn.ts";
import { loopCall } from "./transport.ts";

export async function setThreadPinned(sessionId: string, pinned: boolean): Promise<void> {
  await loopCall("session.pin", { sessionId, pinned });
  // Core announces the change too; asking for the rebuild here means the row
  // moves the moment the call returns, not whenever that news lands.
  notifyThreadChanged(sessionId);
}
