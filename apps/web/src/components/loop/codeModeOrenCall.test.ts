import { describe, expect, it } from "vitest";

import { literalArgs, singleOrenToolIn, unwrapCodeModeOrenCall } from "./codeModeOrenCall";
import type { LoopToolEntry } from "./loopEntry";

function execute(code: string, output?: string, extra: Partial<LoopToolEntry> = {}): LoopToolEntry {
  return { name: "execute", args: { code }, isError: false, isPartial: false, ...(output ? { output } : {}), ...extra };
}

describe("code-mode oren calls", () => {
  // Scripts copied from opencode threads in a real oren.db.
  it("shows opencode's settings script as the settings tool", () => {
    const tool = unwrapCodeModeOrenCall(
      execute("const r = await tools.oren.settings_get({});\nreturn r;", '[{"key":"theme","value":"system"}]'),
    );
    expect(tool).toMatchObject({ name: "oren__settings_get", args: {}, output: '[{"key":"theme","value":"system"}]' });
  });

  it("reads plain-data arguments, as written", () => {
    const tool = unwrapCodeModeOrenCall(
      execute(`const r = await tools.oren.thread_read({thread_id:"31973f1a", 'limit': 5,}); return r;`),
    );
    expect(tool).toMatchObject({ name: "oren__thread_read", args: { thread_id: "31973f1a", limit: 5 } });
  });

  it("recognises Codex's naming", () => {
    expect(singleOrenToolIn('const r = await tools.mcp__oren__artifact_list({cwd:"/p"}); text(r);')?.tool).toBe(
      "artifact_list",
    );
  });

  it("falls back to no arguments when they are variables or template strings", () => {
    const script = "const content = `<html>`;\nconst r = await tools.oren.artifact_create({ title: 'x', content });";
    expect(literalArgs(script, singleOrenToolIn(script)!.argsAt)).toEqual({});
  });

  it("marks a script that threw as failed", () => {
    const tool = unwrapCodeModeOrenCall(
      execute('await tools.oren.thread_read({thread_id:"t"})', "Error: thread t is not a subthread of this thread"),
    );
    expect(tool?.isError).toBe(true);
  });

  it("leaves scripts alone that call no oren tool, or several", () => {
    expect(unwrapCodeModeOrenCall(execute('const r = await search({query:"thread_start", namespace:"oren"});'))).toBeNull();
    expect(
      unwrapCodeModeOrenCall(execute("await Promise.all([tools.oren.artifact_list({}), tools.oren.thread_list({})])")),
    ).toBeNull();
  });

  it("finds the script whatever the code tool and its field are called", () => {
    // loop: `code` tool, MCP tools as `server__tool`.
    const loopCall = { ...execute(""), name: "code", args: { code: 'return await tools.oren__settings_set({key:"theme",value:"dark"})' } };
    expect(unwrapCodeModeOrenCall(loopCall)).toMatchObject({ name: "oren__settings_set", args: { key: "theme", value: "dark" } });
    // Codex: `exec`, raw script under another field.
    const codexCall = { ...execute(""), name: "exec", args: { input: "const r = await tools.mcp__oren__artifact_list({}); text(r);" } };
    expect(unwrapCodeModeOrenCall(codexCall)?.name).toBe("oren__artifact_list");
    // A harness that names server tools `server_tool`.
    expect(singleOrenToolIn("await tools.oren_thread_list({})")?.tool).toBe("thread_list");
  });

  it("still reads scripts from before the app was renamed", () => {
    expect(unwrapCodeModeOrenCall(execute('return await tools.fx.thread_read({thread_id:"t"})'))?.name).toBe("oren__thread_read");
    expect(singleOrenToolIn("await tools.mcp__fx__thread_list({})")?.tool).toBe("thread_list");
  });

  it("never reads a shell command or an MCP tool's content as a script", () => {
    expect(unwrapCodeModeOrenCall({ ...execute("await tools.oren.settings_get({})"), name: "bash" })).toBeNull();
    const artifact = { ...execute(""), name: "oren__artifact_create", args: { content: "await tools.oren.thread_list({})" } };
    expect(unwrapCodeModeOrenCall(artifact)).toBeNull();
  });
});
