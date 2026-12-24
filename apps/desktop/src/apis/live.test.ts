/** Connections that stay open, against real servers: Socket.IO's hello, and event streams that go quiet. */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import type { SocketFrame, StreamEvent } from "@oren/api-client";
import { WebSocketServer } from "ws";

import { CookieJar } from "./cookies.js";
import { sendHttp } from "./httpSend.js";
import { openWebSocket, type SocketNews } from "./socketSession.js";

let server: Server;
let sockets: WebSocketServer;
let base = "";
/** What the Socket.IO server got, in order. */
const packets: string[] = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === "/header") return void response.writeHead(200, { "X-Back": request.headers["x-name"] as string }).end();
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    response.write("data: one\n\n");
  });
  sockets = new WebSocketServer({ server });
  sockets.on("connection", (socket, request) => {
    const isRefusing = request.url!.includes("refuse=1");
    socket.send('0{"sid":"a"}');
    socket.on("message", (data: Buffer) => {
      const packet = data.toString();
      packets.push(packet);
      if (packet.startsWith("40")) setTimeout(() => socket.send(isRefusing ? '44/chat,{"message":"no"}' : '40/chat,{"sid":"b"}'), 20);
      if (packet.startsWith("42")) socket.send('42/chat,["said",{"é":1}]');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  sockets.close();
  server.closeAllConnections();
  server.close();
});

async function until(ready: () => boolean): Promise<void> {
  for (let tries = 0; tries < 200 && !ready(); tries += 1) await Bun.sleep(10);
  expect(ready()).toBe(true);
}

test("Socket.IO is open once the server has let it in, and events come with their names", async () => {
  const heard: SocketNews[] = [];
  const session = openWebSocket(`http://${base}/chat`, [["X-Name", "é日"]], true, (news) => heard.push(news));
  expect(() => session.send({ type: "json", data: "1", event: "early" })).toThrow("isn't connected");
  await until(() => heard.at(-1)?.status === "open");
  session.send({ type: "json", data: '{"a":1}', event: "say" });
  const frames = (): SocketFrame[] => heard.flatMap((news) => news.frames).filter(({ direction }) => direction !== "system");
  await until(() => frames().length === 2);
  expect(frames()).toMatchObject([{ direction: "sent", event: "say" }, { direction: "received", event: "said", text: '{"é":1}' }]);
  expect(packets).toEqual(["40/chat,", '42/chat,["say",{"a":1}]']);
  session.close();
});

test("a Socket.IO server that refuses is a failure, not a connection", async () => {
  const heard: SocketNews[] = [];
  openWebSocket(`ws://${base}/chat?refuse=1`, [], true, (news) => heard.push(news));
  await until(() => heard.at(-1)?.status === "failed");
  expect(heard.at(-1)!.frames[0]!.text).toContain('{"message":"no"}');
});

const stream = (options: { timeoutMs?: number; signal?: AbortSignal; onEvents?: (events: readonly StreamEvent[]) => void }) =>
  sendHttp(
    { method: "GET", url: `http://${base}/events`, headers: [], body: null, ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}) },
    { signal: options.signal ?? new AbortController().signal, cookies: new CookieJar(), ...(options.onEvents ? { onEvents: options.onEvents } : {}) },
  );

test("an event stream says it is open before its first event, and stopping it keeps what came", async () => {
  const stop = new AbortController();
  const heard: number[] = [];
  const { text, status } = await stream({ signal: stop.signal, onEvents: (events) => heard.push(events.length) && events.length > 0 && stop.abort() });
  expect(heard).toEqual([0, 1]);
  expect([status, text]).toEqual([200, "data: one\n\n"]);
});

test("one that goes quiet for longer than it may says so", async () => {
  expect(await stream({ timeoutMs: 200 }).catch((error: Error) => error.message)).toBe("No answer after 0 s.");
});

test("a header in any script arrives, and is read back", async () => {
  const answer = await sendHttp({ method: "GET", url: `http://${base}/header`, headers: [["X-Name", "é日"]], body: null }, { signal: new AbortController().signal, cookies: new CookieJar() });
  expect(answer.headers.find(([name]) => name === "X-Back")![1]).toBe("é日");
});
