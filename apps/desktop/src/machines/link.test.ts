/** The dialing end alone, against servers that aren't there, are too old, or come back. */
import { afterEach, expect, test } from "bun:test";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";

import { waitFor } from "../core/testing.js";
import { MachineLink, type LinkState } from "./link.js";

/** Longer than any test: a retry that comes sooner was asked for. */
const NEVER_MS = 60_000;

let server: Server | undefined;
let link: MachineLink;

afterEach(() => {
  link.stop();
  server?.close();
  server = undefined;
});

async function listen(port = 0): Promise<number> {
  server = createServer().listen(port, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as AddressInfo).port;
}

function dial(port: number, retryMinMs: number): LinkState[] {
  link = new MachineLink({ route: () => ({ baseUrl: `http://127.0.0.1:${port}`, headers: {} }), token: "t", retryMinMs });
  const states: LinkState[] = [];
  link.on("state", (state) => states.push(state));
  link.start();
  return states;
}

test("waking dials at once instead of waiting for the next retry", async () => {
  const port = await listen();
  server!.close();
  dial(port, NEVER_MS);
  await waitFor(() => link.state === "offline");
  await listen(port);
  new WebSocketServer({ server: server! });
  link.wake();
  await waitFor(() => link.state === "online");
});

test("another version of oren shows as outdated until one of them is updated", async () => {
  const port = await listen();
  let updated = false;
  const sockets = new WebSocketServer({ noServer: true });
  server!.on("upgrade", (request, socket, head) => {
    if (updated) sockets.handleUpgrade(request, socket, head, () => undefined);
    else socket.end("HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\n\r\n");
  });
  const states = dial(port, 10);
  await waitFor(() => link.state === "outdated");
  updated = true;
  await waitFor(() => link.state === "online");
  expect(states).toEqual(["connecting", "outdated", "online"]);
});
