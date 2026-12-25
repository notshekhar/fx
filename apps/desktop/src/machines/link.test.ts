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

/** `right`: whether the machine that answers is the one paired with. */
function dial(port: number, retryMinMs: number, right = true): LinkState[] {
  const route = () => ({ baseUrl: `http://127.0.0.1:${port}`, headers: {} });
  link = new MachineLink({ route, isRightMachine: async () => right, token: "t", retryMinMs });
  const states: LinkState[] = [];
  link.on("state", (state) => states.push(state));
  link.start();
  return states;
}

/** Answers every dial with this status until the returned `letIn` is called. */
function turnAway(status: string): { letIn: () => void } {
  let open = false;
  const sockets = new WebSocketServer({ noServer: true });
  server!.on("upgrade", (request, socket, head) => {
    if (open) sockets.handleUpgrade(request, socket, head, () => undefined);
    else socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  });
  return {
    letIn: () => {
      open = true;
    },
  };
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
  const { letIn } = turnAway("426 Upgrade Required");
  const states = dial(port, 10);
  await waitFor(() => link.state === "outdated");
  letIn();
  await waitFor(() => link.state === "online");
  expect(states).toEqual(["connecting", "outdated", "online"]);
});

test("a machine that turned this one away is still tried, and lets it back in", async () => {
  const port = await listen();
  const { letIn } = turnAway("401 Unauthorized");
  const states = dial(port, 10);
  await waitFor(() => link.state === "refused");
  letIn();
  await waitFor(() => link.state === "online");
  expect(states).toEqual(["connecting", "refused", "online"]);
});

test("being turned away by another machine under the same name only means offline", async () => {
  const port = await listen();
  turnAway("401 Unauthorized");
  const states = dial(port, 10, false);
  let tries = 0;
  link.on("unreached", () => (tries += 1));
  await waitFor(() => tries >= 2);
  expect(states).toEqual(["connecting", "offline"]);
});

test("reconnecting dials at once and shows it", async () => {
  const port = await listen();
  server!.close();
  const states = dial(port, NEVER_MS);
  await waitFor(() => link.state === "offline");
  await listen(port);
  new WebSocketServer({ server: server! });
  link.reconnect();
  await waitFor(() => link.state === "online");
  expect(states).toEqual(["connecting", "offline", "connecting", "online"]);
});

test("reconnecting gives up on a dial that hangs", async () => {
  const port = await listen();
  let dials = 0;
  const sockets = new WebSocketServer({ noServer: true });
  server!.on("upgrade", (request, socket, head) => {
    dials += 1;
    // The first is never answered, like a machine that fell asleep.
    if (dials > 1) sockets.handleUpgrade(request, socket, head, () => undefined);
  });
  dial(port, NEVER_MS);
  await waitFor(() => dials === 1);
  link.reconnect();
  await waitFor(() => link.state === "online");
});
