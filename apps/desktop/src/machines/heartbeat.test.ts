import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import type { WebSocket } from "ws";

import { waitFor } from "../core/testing.js";
import { endWhenSilent } from "./heartbeat.js";

class FakeSocket extends EventEmitter {
  pings = 0;
  ended = false;
  answers = true;
  ping(): void {
    this.pings += 1;
    if (this.answers) this.emit("pong");
  }
  terminate(): void {
    this.ended = true;
    this.emit("close");
  }
}

test("a connection lives while it answers and ends once it falls silent", async () => {
  const socket = new FakeSocket();
  endWhenSilent(socket as unknown as WebSocket, 5);
  await waitFor(() => socket.pings >= 3);
  expect(socket.ended).toBe(false);
  socket.answers = false;
  await waitFor(() => socket.ended);
});
