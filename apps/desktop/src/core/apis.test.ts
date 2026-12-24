/** The API panel's RPC over real files, a real HTTP server, and the real sandbox. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createSocket } from "node:dgram";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";

import { EMPTY_BODY, row, type Collection, type EnvironmentDraft, type HistoryEntry, type RequestDraft, type ScopeDraft, type SendResult, type TreeNode, type Variable } from "@oren/api-client";
import WebSocket from "ws";

import { Apis, type ApiNews } from "../apis/index.js";
import { openStore } from "../store/index.js";
import { apiHandlers } from "./handlers/apis.js";

const home = realpathSync(mkdtempSync(join(tmpdir(), "oren-apis-")));
const project = join(home, "project");
const news: ApiNews[] = [];
const store = openStore(":memory:");
const apis = new Apis({
  store: store.apis,
  notify: (item) => news.push(item),
  scriptWorker: join(import.meta.dir, "..", "apis", "scriptWorker.ts"),
  trash: async (path) => rmSync(path, { recursive: true }),
  home,
});
const handlers = apiHandlers(apis);
const call = async <T>(method: string, params: Record<string, unknown>) => (await handlers[`api.${method}`]!(params)) as T;

let server: Server;
let base = "";
let root = "";

beforeAll(async () => {
  mkdirSync(project);
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const { pathname } = new URL(request.url!, "http://x");
      if (pathname === "/away") return void response.writeHead(302, { Location: base.replace("127.0.0.1", "localhost") + "/echo" }).end();
      if (pathname === "/login") return void response.writeHead(200, { "Set-Cookie": "sid=abc; Path=/" }).end("in");
      if (pathname === "/gzip") return void response.writeHead(200, { "Content-Encoding": "gzip", "Content-Type": "text/plain" }).end(gzipSync("squeezed"));
      if (pathname === "/image") return void response.writeHead(200, { "Content-Type": "image/png" }).end(Buffer.from([0x89, 0, 1]));
      if (pathname === "/events") {
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        response.write("id: 1\ndata: one\ndata: more\n\n");
        return void setTimeout(() => response.end("event: bye\r\ndata: two\r\n\r\n"), 30);
      }
      if (pathname === "/hang") return;
      const status = Number(/^\/status\/(\d+)/.exec(pathname)?.[1] ?? 200);
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(chunks).toString("latin1") }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  ({ root } = await call<{ root: string }>("create", { project, name: "Shop API" }));
});

afterAll(() => {
  apis.close();
  server.closeAllConnections();
  server.close();
  store.db.close();
  rmSync(home, { recursive: true, force: true });
});

const collections = (of = project) => call<Collection[]>("collections", { project: of });
const paths = (nodes: readonly TreeNode[]): string[] => nodes.flatMap((node) => (node.kind === "folder" ? [`${node.name}/`, ...paths(node.children)] : [node.name]));
const opened = (path: string) => call<{ draft: RequestDraft; revision: string }>("request", { root, path });

async function make(change: Partial<RequestDraft>, dir = root): Promise<{ path: string; draft: RequestDraft }> {
  const { path } = await call<{ path: string }>("createRequest", { root, dir, type: "http" });
  const { draft, revision } = await opened(path);
  const saved = await call<{ path: string; draft: RequestDraft }>("saveRequest", { root, path, draft: { ...draft, ...change }, revision });
  return { path: saved.path, draft: saved.draft };
}

let runs = 0;
const send = (request: { path: string; draft: RequestDraft }) => call<SendResult>("send", { root, ...request, runId: `run-${++runs}` });
const echoed = ({ response, error }: SendResult) => {
  expect(error).toBeNull();
  return JSON.parse(response!.text!) as { method: string; url: string; headers: Record<string, string>; body: string };
};
const soon = async (ready: () => boolean) => {
  for (let tries = 0; tries < 200 && !ready(); tries += 1) await Bun.sleep(10);
  expect(ready()).toBe(true);
};

describe("collections in a project", () => {
  test("a new one is a folder in the project, listed only there", async () => {
    expect(root).toBe(join(project, "Shop API"));
    expect(readFileSync(join(root, "ping.yml"), "utf8")).toBe("info:\n  name: Shop API\n");
    expect((await collections()).map(({ name }) => name)).toEqual(["Shop API"]);
    expect(await collections(join(home, "other"))).toEqual([]);
  });

  test("ones already in the project's folder, and Ping's, are offered", async () => {
    const [inside, ping] = [join(project, "docs", "bruno"), join(home, "ping-api")];
    for (const dir of [inside, ping]) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "opencollection.yml"), "info:\n  name: X\n");
    }
    mkdirSync(join(home, ".ping"));
    const db = new DatabaseSync(join(home, ".ping", "ping.db"));
    db.exec("CREATE TABLE collections (path TEXT, position INTEGER)");
    db.prepare("INSERT INTO collections VALUES (?, 0)").run(ping);
    db.close();
    expect(await call<object>("suggestions", { project })).toEqual({ project: [inside], ping: [ping] });
    await call("open", { project, path: ping });
    expect(await call<object>("suggestions", { project })).toEqual({ project: [inside], ping: [] });
    await call("close", { project, root: ping });
    expect(existsSync(join(ping, "opencollection.yml"))).toBe(true);
    expect(await collections()).toHaveLength(1);
  });

  test("files follow their request's name, and a file changed elsewhere isn't overwritten unasked", async () => {
    const { path, draft } = await make({ name: "List users", url: "x" });
    expect(path).toBe(join(root, "List users.yml"));
    const { revision } = await opened(path);
    writeFileSync(path, readFileSync(path, "utf8").replace("url: x", "url: theirs"));
    expect(await call<object>("saveRequest", { root, path, draft: { ...draft, url: "mine" }, revision })).toEqual({ conflict: true });
    expect(readFileSync(path, "utf8")).toContain("url: theirs");
    await call("saveRequest", { root, path, draft: { ...draft, url: "mine" }, revision, force: true });
    expect(readFileSync(path, "utf8")).toContain("url: mine");
    const copy = await call<{ path: string }>("duplicate", { root, path });
    expect(copy.path).toBe(join(root, "List users copy.yml"));
    await call("remove", { root, path: copy.path });
    expect(existsSync(copy.path)).toBe(false);
  });

  test("a file added by another program shows up", async () => {
    news.length = 0;
    mkdirSync(join(root, "ci"));
    writeFileSync(join(root, "ci", "deploy.yml"), "jobs:\n  a: 1\n");
    writeFileSync(join(root, "Outside.yml"), "info:\n  name: From outside\n  seq: 1\nhttp:\n  url: y\n");
    await soon(() => news.some(({ kind }) => kind === "changed"));
    const [collection] = await collections();
    expect(paths(collection!.nodes)).toContain("From outside");
    expect(paths(collection!.nodes)).not.toContain("ci/");
  });

  test("nothing outside the collection can be read or deleted through it", async () => {
    writeFileSync(join(home, "secret.yml"), "http:\n  url: x\n");
    await expect(call("remove", { root, path: join(home, "secret.yml") })).rejects.toThrow("isn't in this collection");
    await expect(call("request", { root, path: join(root, "..", "..", "secret.yml") })).rejects.toThrow("isn't in this collection");
  });
});

describe("sending", () => {
  test("variables, headers and auth come from the request, its folders and the collection", async () => {
    const { path: envPath } = await call<{ path: string }>("createEnvironment", { root, name: "Local" });
    const env = await call<{ draft: EnvironmentDraft; revision: string }>("environment", { root, path: envPath });
    const variables = [{ ...row("host", base), secret: false }, { ...row("token", "s3cret"), secret: true }, { ...row("team", "a b/c"), secret: false }];
    await call("saveEnvironment", { root, path: envPath, draft: { name: "Local", variables }, revision: env.revision });
    expect(readFileSync(envPath, "utf8")).not.toContain("s3cret");

    const { path: folder } = await call<{ path: string }>("createFolder", { root, dir: root });
    for (const [path, change] of [
      [root, { headers: [row("X-Who", "collection"), row("X-All", "1")], auth: { mode: "bearer", token: "{{token}}", username: "", password: "" } }],
      [folder, { headers: [row("x-who", "folder")] }],
    ] as const) {
      const scope = await call<{ draft: ScopeDraft; revision: string }>("scope", { root, path });
      await call("saveScope", { root, path, draft: { ...scope.draft, ...change }, revision: scope.revision });
    }
    const request = await make({ name: "Echo", url: "{{host}}/echo/:team?q=1", pathParams: [row("team", "{{team}}")] }, folder);
    const { url, headers } = echoed(await send(request));
    expect(url).toBe("/echo/a%20b%2Fc?q=1");
    expect(headers).toMatchObject({ "x-who": "folder", "x-all": "1", authorization: "Bearer s3cret" });

    const known = await call<Variable[]>("variables", { root, path: request.path, variables: [row("host", "own")] });
    expect(known.find(({ name }) => name === "host")).toMatchObject({ value: "own", source: "Request" });
    expect(known.find(({ name }) => name === "token")).toMatchObject({ source: "Local", secret: true });
  });

  test("a URL with a variable nothing sets isn't sent", async () => {
    const { error, sent } = await send(await make({ name: "Unset", url: "{{nope}}/x" }));
    expect(error).toContain("{{nope}}");
    expect(sent).toBeNull();
  });

  test("every body type arrives as it should", async () => {
    writeFileSync(join(root, "note.txt"), "from a file");
    const bodies = [
      [{ mode: "json", json: '{"a":"{{team}}"}' }, "application/json", '{"a":"a b/c"}'],
      [{ mode: "form-urlencoded", form: [row("a b", "1&2"), row("off", "x", false)] }, "application/x-www-form-urlencoded", "a+b=1%262"],
      [{ mode: "file", filePath: "note.txt" }, "text/plain", "from a file"],
    ] as const;
    for (const [body, type, text] of bodies) {
      const got = echoed(await send(await make({ name: "Body", method: "POST", url: `${base}/echo`, body: { ...EMPTY_BODY, ...body } })));
      expect([got.headers["content-type"], got.body]).toEqual([type, text]);
    }
    const parts = echoed(await send(await make({ name: "Parts", method: "POST", url: `${base}/echo`, body: { ...EMPTY_BODY, mode: "multipart-form", multipart: [row("n", "v"), row("f", "@file(note.txt)")] } })));
    expect(parts.body).toContain('name="n"\r\n\r\nv\r\n');
    expect(parts.body).toContain('name="f"; filename="note.txt"\r\nContent-Type: text/plain\r\n\r\nfrom a file\r\n');
  });

  test("a redirect to another site loses the token; cookies come back; bodies are unpacked", async () => {
    const away = echoed(await send(await make({ name: "Away", url: `${base}/away` })));
    expect(away.headers["authorization"]).toBeUndefined();
    await send(await make({ name: "Login", url: `${base}/login` }));
    expect(echoed(await send(await make({ name: "After login", url: `${base}/echo` }))).headers["cookie"]).toBe("sid=abc");
    expect((await send(await make({ name: "Gzip", url: `${base}/gzip` }))).response!.text).toBe("squeezed");
    expect((await send(await make({ name: "Image", url: `${base}/image` }))).response).toMatchObject({ text: null, base64: "iQAB", size: 3 });
  });

  test("an event stream is told as it arrives, and stopping one that hangs says so", async () => {
    news.length = 0;
    const { response } = await send(await make({ name: "Events", url: `${base}/events` }));
    const events = news.flatMap((item) => (item.kind === "stream" ? item.events : []));
    expect(events.map(({ index, event, data, id }) => [index, event, data, id])).toEqual([[1, "message", "one\nmore", "1"], [2, "bye", "two", "1"]]);
    expect(response!.text).toContain("data: two");
    const hanging = await make({ name: "Hang", url: `${base}/hang` });
    const waiting = call<SendResult>("send", { root, ...hanging, runId: "hang" });
    await Bun.sleep(50);
    await call("cancel", { runId: "hang" });
    expect((await waiting).error).toBe("Cancelled");
  });

  test("scripts change the request, set variables for the next one, and test the answer", async () => {
    const request = await make({
      name: "Scripted",
      method: "POST",
      url: `${base}/echo`,
      scripts: {
        pre: `request.headers.set("X-Stamp", "{{team}}"); request.method = "PUT"; oren.vars.set("seen", "yes");`,
        post: `ping.env.set("last", response.json.method, { persist: true });`,
        tests: `test("is put", () => expect(response.json.method).toBe("PUT"));`,
      },
      assertions: [{ expression: "res.status", operator: "eq", value: "404", enabled: true }],
    });
    const result = await send(request);
    expect(echoed(result)).toMatchObject({ method: "PUT", headers: { "x-stamp": "a b/c", authorization: "Bearer s3cret" } });
    expect(result.report.tests.map(({ passed }) => passed)).toEqual([true, false]);
    const file = readFileSync(join(root, "environments", "Local.yml"), "utf8");
    expect(file).toContain("- name: last\n    value: PUT");
    expect(file).not.toContain("s3cret");
    expect(echoed(await send(await make({ name: "Next", url: `${base}/echo?{{seen}}={{last}}` }))).url).toBe("/echo?yes=PUT");
    expect(echoed(await send(request)).headers["authorization"]).toBe("Bearer s3cret");
  });

  test("a folder runs in order and can stop at the first failure", async () => {
    const { path: dir } = await call<{ path: string }>("createFolder", { root, dir: root });
    const made: string[] = [];
    for (const status of [200, 500, 201]) made.push((await make({ name: `Run ${status}`, url: `${base}/status/${status}` }, dir)).path);
    const run = async (stopOnFailure: boolean) => {
      news.length = 0;
      await call("run", { root, runId: "all", paths: made, stopOnFailure });
      return news.flatMap((item) => (item.kind === "progress" && item.status !== "running" ? [item.status] : []));
    };
    expect(await run(false)).toEqual(["passed", "failed", "passed"]);
    expect(await run(true)).toEqual(["passed", "failed", "skipped"]);
  });

  test("what was sent is in this project's history only, and can be sent again", async () => {
    const history = await call<HistoryEntry[]>("history", { project, search: "status/500" });
    expect(history[0]).toMatchObject({ status: 500, method: "GET", root });
    expect(await call<HistoryEntry[]>("history", { project: join(home, "other") })).toEqual([]);
    expect((await call<SendResult>("historyResend", { id: history[0]!.id, runId: "again" })).response!.status).toBe(500);
  });

  test("copies as cURL, and reads that cURL back", async () => {
    const request = await make({ name: "Copy", method: "POST", url: `${base}/echo?a=1`, body: { ...EMPTY_BODY, mode: "json", json: `{"it's":1}` } });
    const { text } = await call<{ text: string }>("copyAs", { root, ...request, format: "curl" });
    const draft = await call<RequestDraft>("importCurl", { text });
    expect(draft).toMatchObject({ method: "POST", url: `${base}/echo?a=1`, auth: { mode: "bearer", token: "s3cret" }, body: { mode: "json", json: '{\n  "it\'s": 1\n}' } });
    const chrome = await call<RequestDraft>("importCurl", { text: "curl 'https://a.dev/x' \\\n  -H 'accept: */*' \\\n  --data-raw $'a=\\'1\\'' --compressed" });
    expect(chrome).toMatchObject({ method: "POST", url: "https://a.dev/x", body: { mode: "form-urlencoded", form: [{ name: "a", value: "'1'" }] } });
  });
});

describe("the mock server", () => {
  const port = 47_391;
  const at = `http://127.0.0.1:${port}`;
  const example = (name: string, body: string, more = {}) => ({ name, status: 200, headers: [], bodyType: "json", body, delayMs: 0, isDefault: false, rules: [], intervalMs: 5, loop: false, ...more });

  beforeAll(async () => {
    await make({
      name: "Get order",
      url: "{{host}}/orders/:id",
      examples: [
        example("Found", `{"id":"{{request.params.id}}","team":"{{team}}","mail":"{{$randomEmail}}"}`),
        example("Missing", `{"error":"none"}`, { status: 404, rules: [{ source: "query", name: "state", value: "gone", enabled: true }] }),
      ],
    });
    await make({ name: "Feed", url: "{{host}}/feed", examples: [example("Ticks", "one\n\nevent: end\ndata: two", { bodyType: "sse" })] });
    for (const [type, url] of [["websocket", "{{host}}/live"], ["udp", `udp://127.0.0.1:${port}`]] as const) {
      const { path } = await call<{ path: string }>("createRequest", { root, dir: root, type });
      const { draft, revision } = await opened(path);
      const socketMock = { echo: true, onConnect: type === "websocket" ? [{ name: "", type: "text", data: "hello {{team}}", event: "" }] : [], replies: [{ match: "type=ping", type: "json", data: `{"pong":"{{message.id}}"}`, event: "", delayMs: 0, enabled: true }] };
      await call("saveRequest", { root, path, draft: { ...draft, url, socketMock }, revision });
    }
    const [collection] = await collections();
    const { running, url, error, ...settings } = collection!.mock;
    await call("mockConfigure", { root, settings: { ...settings, port } });
    expect(await call<object>("mockStart", { root })).toMatchObject({ running: true, error: null, url: at });
  });

  test("answers with the example that fits", async () => {
    const found = (await (await fetch(`${at}/api/orders/42`)).json()) as Record<string, string>;
    expect(found).toMatchObject({ id: "42", team: "a b/c" });
    expect(found["mail"]).toEndWith("@example.com");
    expect((await fetch(`${at}/orders/42?state=gone`)).status).toBe(404);
    expect((await fetch(`${at}/orders/42`, { headers: { "X-Mock-Example": "missing" } })).status).toBe(404);
    expect((await fetch(`${at}/orders/42`, { method: "DELETE" })).status).toBe(405);
    expect((await fetch(`${at}/nothing/here`)).status).toBe(404);
    expect(await (await fetch(`${at}/feed`)).text()).toBe("data: one\n\nevent: end\ndata: two\n\n");
    // Without an example, the last real answer.
    expect((await fetch(`${at}/status/500`)).headers.get("x-mock-source")).toBe("recorded");
    const { log } = await call<{ log: { path: string }[] }>("mockActivity", { root });
    expect(log.some(({ path }) => path === "/orders/42?state=gone")).toBe(true);
  });

  test("a second mock on the same port says why it can't start", async () => {
    const other = await call<{ root: string }>("create", { project, name: "Other" });
    const { mock } = (await collections()).find((entry) => entry.root === other.root)!;
    await call("mockConfigure", { root: other.root, settings: { ...mock, port } });
    expect(await call<object>("mockStart", { root: other.root })).toMatchObject({ running: false, error: `Port ${port} is already in use. Pick another one.` });
    await call("close", { project, root: other.root });
  });

  test("oren's own WebSocket requests reach it, and it answers by rule or echo", async () => {
    news.length = 0;
    const path = join(root, "New WebSocket.yml");
    const { draft } = await opened(path);
    const heard = () => news.flatMap((item) => (item.kind === "socket" ? item.frames : [])).filter(({ direction }) => direction === "received").map(({ text }) => text);
    await call("socketOpen", { root, path, socketId: "s1", draft: { ...draft, url: `ws://127.0.0.1:${port}/live` } });
    await soon(() => heard().length === 1);
    for (const data of [`{"type":"ping","id":7}`, "{{team}}"]) await call("socketSend", { socketId: "s1", message: { type: "text", data } });
    await soon(() => heard().length === 3);
    expect(heard()).toEqual(["hello a b/c", '{"pong":"7"}', "a b/c"]);
    await call("mockBroadcast", { root, type: "text", data: "all" });
    await soon(() => heard().length === 4);
    await call("socketClose", { socketId: "s1" });
    expect(news.findLast((item) => item.kind === "socket")).toMatchObject({ status: "closed" });
  });

  test("UDP shares the port", async () => {
    news.length = 0;
    const path = join(root, "New UDP.yml");
    const { draft } = await opened(path);
    await call("socketOpen", { root, path, socketId: "u1", draft });
    await soon(() => news.some((item) => item.kind === "socket" && item.status === "open"));
    await call("socketSend", { socketId: "u1", message: { type: "hex", data: "68 69" } });
    await soon(() => news.some((item) => item.kind === "socket" && item.frames.some(({ direction, text }) => direction === "received" && text === "hi")));
    await call("socketClose", { socketId: "u1" });
  });

  test("a stopped mock lets go of its port", async () => {
    const client = new WebSocket(`ws://127.0.0.1:${port}/live`);
    client.on("error", () => {});
    await new Promise((resolve) => client.once("message", resolve));
    await call("mockStop", { root });
    await soon(() => client.readyState === WebSocket.CLOSED);
    await expect(fetch(at)).rejects.toThrow();
    const udp = createSocket("udp4");
    await new Promise<void>((resolve, reject) => udp.once("error", reject).bind(port, "127.0.0.1", resolve));
    udp.close();
  });
});
