/** The agents' API collections tool over MCP, on real files in a project of its own. */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Apis, type ApiNews } from "../../apis/index.js";
import { openStore } from "../../store/index.js";
import { McpSession } from "../protocol.js";
import { apiTools } from "./apis.js";

let home: string;
let project: string;
let apis: Apis;
let news: ApiNews[];
let store: ReturnType<typeof openStore>;

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "oren-api-tool-")));
  project = join(home, "project");
  mkdirSync(project);
  news = [];
  store = openStore(":memory:");
  apis = new Apis({ store: store.apis, notify: (item) => news.push(item), trash: async (path) => rmSync(path, { recursive: true }), home });
});
afterEach(() => {
  apis.close();
  rmSync(home, { recursive: true });
});

async function raw(args: Record<string, unknown>, inProject = true): Promise<{ text: string; isError: boolean }> {
  const mcp = new McpSession(() => apiTools(apis, () => (inProject ? project : null)), { sessionId: "thread-1" }, { name: "oren", version: "0", instructions: "" });
  const response = await mcp.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "api_collections", arguments: args } });
  const { content, isError = false } = (response as { result: { content: { text: string }[]; isError?: boolean } }).result;
  return { text: content[0]!.text, isError };
}

async function call(action: string, args: Record<string, unknown> = {}): Promise<Record<string, any>> {
  const { text, isError } = await raw({ action, ...args });
  if (isError) throw new Error(text);
  return JSON.parse(text) as Record<string, any>;
}

const list = async () => (await call("list"))["collections"] as Record<string, any>[];

describe("requests", () => {
  test("the first one brings its collection and folders, and the panel hears of it", async () => {
    const added = await call("add_request", { collection: "Shop", folder: "Users/Admin", name: "Create user", url: "{{host}}/users/:id", body: { name: "Ada" } });
    expect(added).toMatchObject({ collection: "Shop", method: "POST", path: join(project, "Shop/Users/Admin/Create user.yml"), missing: ["id has no value", "host isn't defined"] });
    expect(news).toContainEqual({ kind: "collections", project });
    const [shop] = await list();
    expect(shop!["requests"]).toMatchObject([{ name: "Create user", folder: "Users/Admin" }]);
  });

  test("several added at once share one collection and one folder", async () => {
    const mcp = new McpSession(() => tools, { sessionId: "t" }, { name: "oren", version: "0", instructions: "" });
    const tools = apiTools(apis, () => project);
    await Promise.all(["A", "B", "C"].map((name, id) => mcp.handle({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "api_collections", arguments: { action: "add_request", folder: "Users", name, url: "https://a.dev" } } })));
    expect(readdirSync(project)).toEqual(["API"]);
    expect(readdirSync(join(project, "API")).toSorted()).toEqual(["Users", "ping.yml"]);
    expect((await list())[0]!["requests"]).toHaveLength(3);
  });

  test("an update changes what it is given and keeps the rest", async () => {
    await call("add_request", { name: "Get user", url: "https://a.dev/users/:id", path_params: { id: "7" }, headers: { "X-A": "1" }, tests: "test('ok', () => {})" });
    const updated = await call("update_request", { request: "get user", name: "Read user", method: "PUT", script_after: "oren.vars.set('a', 1)", variables: { a: "1" } });
    expect(updated["path"]).toBe(join(project, "API/Read user.yml"));
    const read = await call("get_request", { request: "Read user" });
    expect(read).toMatchObject({ method: "PUT", path_params: { id: "7" }, headers: { "X-A": "1" }, tests: "test('ok', () => {})", script_after: "oren.vars.set('a', 1)", variables: { a: "1" } });
  });

  test("sockets, GraphQL and curl commands", async () => {
    const chat = await call("add_request", { type: "socketio", name: "Chat", url: "https://a.dev", messages: [{ event: "hi", data: { a: 1 } }] });
    const graph = await call("add_request", { type: "graphql", name: "Graph", url: "https://a.dev/graphql", body: "{ me { id } }", graphql_variables: { a: 1 } });
    const curl = await call("add_request", { name: "Pasted", curl: "curl -X DELETE https://a.dev/x -H 'X-B: 2'" });
    expect([chat["type"], graph["type"], curl["method"]]).toEqual(["socketio", "graphql", "DELETE"]);
    expect((await call("get_request", { request: "Chat" }))["messages"]).toMatchObject([{ event: "hi" }]);
    expect((await call("get_request", { request: "Graph" }))["body"]).toBe("{ me { id } }");
  });

  test("two of one name have to be told apart", async () => {
    for (const folder of ["Users", "Orders"]) await call("add_request", { folder, name: "Get", url: "https://a.dev" });
    await expect(call("delete_request", { request: "Get" })).rejects.toThrow("Several requests");
    const deleted = await call("delete_request", { request: "Orders/Get" });
    expect(existsSync(deleted["path"])).toBe(false);
    expect((await list())[0]!["requests"]).toMatchObject([{ folder: "Users" }]);
  });
});

describe("folders and collections", () => {
  test("a folder shares headers and auth, and is renamed and deleted", async () => {
    await call("add_folder", { folder: "Users", headers: { "X-Team": "a" }, auth: { type: "bearer", token: "{{token}}" } });
    expect(readFileSync(join(project, "API/Users/folder.yml"), "utf8")).toContain("X-Team");
    await call("update_folder", { folder: "Users", name: "People" });
    expect((await list())[0]!["folders"]).toMatchObject([{ name: "People" }]);
    await call("delete_folder", { folder: "People" });
    expect((await list())[0]!["folders"]).toEqual([]);
  });

  test("a folder with other files in it stays", async () => {
    const { path } = await call("add_folder", { folder: "Users" });
    writeFileSync(join(path, "notes.txt"), "mine");
    await expect(call("delete_folder", { folder: "Users" })).rejects.toThrow("notes.txt");
    await expect(call("delete_folder", { folder: "/" })).rejects.toThrow("delete_collection");
    expect(existsSync(join(path, "notes.txt"))).toBe(true);
  });

  test("a collection is added, renamed and deleted by its name", async () => {
    await call("add_collection", { collection: "Shop", variables: { host: "https://a.dev" } });
    await call("update_collection", { collection: "Shop", name: "Store" });
    expect(await list()).toMatchObject([{ collection: "Store", variables: { host: "https://a.dev" } }]);
    await expect(call("delete_collection")).rejects.toThrow("collection is required");
    expect(await call("delete_collection", { collection: "Store" })).not.toHaveProperty("note");
    expect([await list(), existsSync(join(project, "Shop"))]).toEqual([[], false]);
  });

  test("files that aren't only the project's collection are never deleted with it", async () => {
    const outside = join(home, "outside");
    mkdirSync(outside);
    writeFileSync(join(project, "main.ts"), "code");
    await apis.collections.open(project, outside);
    await apis.collections.open(project, project);
    expect((await call("delete_collection", { collection: "outside" }))["note"]).toContain("isn't inside the project's");
    expect((await call("delete_collection", { collection: "project" }))["note"]).toContain("isn't inside the project's");

    await call("add_collection", { collection: "Shop" });
    writeFileSync(join(project, "Shop/server.ts"), "code");
    expect((await call("delete_collection", { collection: "Shop" }))["note"]).toContain("server.ts");

    const { root } = await call("add_collection", { collection: "Shared" });
    await apis.collections.open(join(home, "elsewhere"), root);
    expect((await call("delete_collection", { collection: "Shared" }))["note"]).toContain("another project");
    for (const path of [outside, join(project, "main.ts"), join(project, "Shop/server.ts"), root]) expect(existsSync(path)).toBe(true);
    expect(await list()).toEqual([]);
  });
});

describe("variables", () => {
  test("an environment is made, and secrets stay out of its file and the answers", async () => {
    const made = await call("set_variables", { environment: "local", variables: { host: "https://a.dev" } });
    expect(made).toMatchObject({ environment: "local", in_use: true });
    await call("set_variables", { environment: "local", variables: { token: "s3cret" }, secret: true });
    expect(readFileSync(join(project, "API/environments/local.yml"), "utf8")).not.toContain("s3cret");
    const { text } = await raw({ action: "list" });
    expect(text).not.toContain("s3cret");
    expect((await list())[0]!["environments"]).toEqual([{ name: "local", variables: { host: "https://a.dev", token: { secret: true } } }]);

    await call("set_variables", { environment: "local", variables: { host: null } });
    const path = join(project, "API/environments/local.yml");
    expect(store.apis.secretsOf(path)).toEqual({ token: "s3cret" });
    expect((await list())[0]!["environments"][0]["variables"]).toEqual({ token: { secret: true } });
  });

  test("another environment doesn't take the chosen one's place until asked", async () => {
    await call("set_variables", { environment: "local", variables: { a: "1" } });
    expect(await call("set_variables", { environment: "stage", variables: { a: "2" } })).toMatchObject({ in_use: false });
    await call("use_environment", { environment: "stage" });
    expect((await list())[0]!["environment_in_use"]).toBe("stage");
    await call("delete_environment", { environment: "stage" });
    expect((await list())[0]!["environments"]).toHaveLength(1);
  });

  test("go to the collection, a folder or a request too, and change nothing else there", async () => {
    await call("add_request", { folder: "Users", name: "Get", url: "https://a.dev" });
    await call("set_variables", { variables: { a: "1" } });
    await call("set_variables", { folder: "Users", variables: { b: "2" }, name: "Not a rename" });
    await call("set_variables", { request: "Get", variables: { c: "3" } });
    const [collection] = await list();
    expect(collection).toMatchObject({ variables: { a: "1" }, folders: [{ name: "Users", variables: { b: "2" } }] });
    expect((await call("get_request", { request: "Get" }))["variables"]).toEqual({ c: "3" });
  });
});

describe("mistakes", () => {
  test("leave nothing behind, and say what is wrong", async () => {
    await expect(call("add_request", { name: "No URL" })).rejects.toThrow("url or curl is required");
    await expect(call("add_request", { url: "https://a.dev", body_type: "yaml" })).rejects.toThrow("body_type must be one of");
    await expect(call("explode")).rejects.toThrow("action must be one of");
    await expect(call("set_variables", { variables: { a: "1" }, secret: true })).rejects.toThrow("Only an environment");
    expect(readdirSync(project)).toEqual([]);
    expect((await raw({ action: "list" }, false)).text).toContain("isn't in a project");
  });

  test("a wrong name lists the right ones", async () => {
    await call("add_collection", { collection: "Shop" });
    await expect(call("get_request", { collection: "Shpo", request: "x" })).rejects.toThrow("Shop (");
    await expect(call("use_environment", { environment: "prod" })).rejects.toThrow("no environment called prod");
  });
});
