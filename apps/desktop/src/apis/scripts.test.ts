/** The script sandbox, as the real thread. */
import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";

import type { Assertion } from "@oren/api-client";

import { ScriptRunner } from "./scripts.js";

const runner = new ScriptRunner(join(import.meta.dir, "scriptWorker.ts"));
afterAll(() => runner.close());

const input = (more: Record<string, unknown> = {}) => ({
  env: { host: "x" }, envName: "Local", runtime: {}, collectionVars: { region: "in" }, folderVars: {}, requestVars: {}, processEnv: {},
  collectionName: "Shop", req: { url: "{{host}}/a", method: "GET", headers: { Accept: "*/*" }, body: "", name: "A", authMode: "none" }, ...more,
});
const run = (code: string, more?: Record<string, unknown>, assertions: Assertion[] = []) => runner.run([{ label: "request", code }], assertions, input(more));
const check = (expression: string, operator: string, value = ""): Assertion => ({ expression, operator, value, enabled: true });

describe("a script", () => {
  test("reads and sets variables, and edits the request", async () => {
    const out = await run(`oren.env.set("token", "t1", { persist: true }); oren.vars.set("n", 2); request.headers.set("X-A", oren.collection.vars.get("region")); request.url = "b"; console.log("hi", { a: 1 });`);
    expect(out.errors).toEqual([]);
    expect(out).toMatchObject({ envChanges: { token: "t1" }, persist: { token: true }, runtimeChanges: { n: 2 }, req: { url: "b", headers: { "X-A": "in" }, changed: { url: true, headers: true } } });
    expect(out.logs).toEqual([{ level: "log", text: 'hi {\n  "a": 1\n}' }]);
  });

  test("tests and assertions report each result, also async ones", async () => {
    const res = { status: 201, statusText: "Created", headers: { "x-id": "9" }, body: '{"user":{"tags":["a"]}}', responseTime: 12, url: "x", size: 5 };
    const out = await run(
      `test("ok", async () => { await oren.sleep(1); expect(response.json.user.tags).toContain("a"); }); test("bad", () => expect(res.status).to.equal(200));`,
      { res },
      [check("res.status", "eq", "201"), check("res('user.tags[0]')", "eq", "b"), check("res.body", "isJson")],
    );
    expect(out.tests.map(({ name, passed }) => [name, passed]).toSorted()).toEqual([["bad", false], ["ok", true], ["res('user.tags[0]') eq b", false], ["res.body isJson", true], ["res.status eq 201", true]]);
  });

  test("an error says where, and a loop without end is stopped", async () => {
    expect((await run("\nnope();")).errors.join()).toContain("nope");
    const started = performance.now();
    expect((await run("while (true) {}")).errors.join()).toContain("Timed out after 5s");
    expect(performance.now() - started).toBeLessThan(8_000);
    expect((await run("await new Promise(() => {})")).errors.join()).toContain("didn't finish");
    expect((await run("oren.vars.set('a', 1)")).runtimeChanges).toEqual({ a: 1 });
  }, 15_000);

  test("a script written for Ping runs as it is", async () => {
    const out = await run(`ping.vars.set("n", 1); oren.vars.set("n", ping.vars.get("n") + 1);`, {}, [check("ping.vars.get('n')", "eq", "2"), check("oren.vars.get('n')", "eq", "2")]);
    expect(out.runtimeChanges).toEqual({ n: 2 });
    expect(out.tests.map(({ passed }) => passed)).toEqual([true, true]);
  });

  test("reaches nothing outside its sandbox", async () => {
    const out = await run(`oren.vars.set("seen", ["process", "fetch", "Bun", "WebAssembly", "importScripts"].filter((name) => typeof globalThis[name] !== "undefined"));
      try { (function () {}).constructor("return process")(); oren.vars.set("got", true); } catch (e) { oren.vars.set("got", false); }`);
    expect(out.runtimeChanges).toEqual({ seen: [], got: false });
  });

  test("memory it may not have is refused", async () => {
    const out = await run("const all = []; while (true) all.push(new Array(1e6).fill(7));");
    expect(out.errors.length).toBeGreaterThan(0);
  }, 15_000);
});
