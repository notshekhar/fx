/** Noticing that the other end of a connection is gone: a machine that went to sleep sends nothing, not even a close. */
import type { WebSocket } from "ws";

export const HEARTBEAT_MS = 15_000;

/** Ends the socket once a ping goes unanswered until the next one is due. */
export function endWhenSilent(socket: WebSocket, everyMs = HEARTBEAT_MS): void {
  let answered = true;
  socket.on("pong", () => {
    answered = true;
  });
  const timer = setInterval(() => {
    if (!answered) return socket.terminate();
    answered = false;
    socket.ping();
  }, everyMs);
  socket.once("close", () => clearInterval(timer));
}
