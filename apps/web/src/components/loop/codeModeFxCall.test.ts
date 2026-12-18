import { describe, expect, it } from "vite-plus/test";

import { literalArgs, singleFxToolIn, unwrapCodeModeFxCall } from "./codeModeFxCall";
import type { LoopToolEntry } from "./loopEntry";

function execute(code: string, output?: string, extra: Partial<LoopToolEntry> = {}): LoopToolEntry {
  return { name: "execute", args: { code }, isError: false, isPartial: false, ...(output ? { output } : {}), ...extra };
}

describe("code-mode fx calls", () => {
  // Scripts copied from opencode threads in a real fx.db.
  it("shows opencode's settings script as the settings tool", () => {
    const tool = unwrapCodeModeFxCall(
      execute("const r = await tools.fx.settings_get({});\nreturn r;", '[{"key":"theme","value":"system"}]'),
    );
    expect(tool).toMatchObject({ name: "fx__settings_get", args: {}, output: '[{"key":"theme","value":"system"}]' });
  });

  it("reads plain-data arguments, as written", () => {
    const tool = unwrapCodeModeFxCall(
      execute(`const r = await tools.fx.thread_read({thread_id:"31973f1a", 'limit': 5,}); return r;`),
    );
    expect(tool).toMatchObject({ name: "fx__thread_read", args: { thread_id: "31973f1a", limit: 5 } });
  });

  it("recognises Codex's naming", () => {
    expect(singleFxToolIn('const r = await tools.mcp__fx__artifact_list({cwd:"/p"}); text(r);')?.tool).toBe(
      "artifact_list",
    );
  });

  it("falls back to no arguments when they are variables or template strings", () => {
    const script = "const content = `<html>`;\nconst r = await tools.fx.artifact_create({ title: 'x', content });";
    expect(literalArgs(script, singleFxToolIn(script)!.argsAt)).toEqual({});
  });

  it("marks a script that threw as failed", () => {
    const tool = unwrapCodeModeFxCall(
      execute('await tools.fx.thread_read({thread_id:"t"})', "Error: thread t is not a subthread of this thread"),
    );
    expect(tool?.isError).toBe(true);
  });

  it("leaves scripts alone that call no fx tool, or several", () => {
    expect(unwrapCodeModeFxCall(execute('const r = await search({query:"thread_start", namespace:"fx"});'))).toBeNull();
    expect(
      unwrapCodeModeFxCall(execute("await Promise.all([tools.fx.artifact_list({}), tools.fx.thread_list({})])")),
    ).toBeNull();
  });

  it("finds the script whatever the code tool and its field are called", () => {
    // loop: `code` tool, MCP tools as `server__tool`.
    const loopCall = { ...execute(""), name: "code", args: { code: 'return await tools.fx__settings_set({key:"theme",value:"dark"})' } };
    expect(unwrapCodeModeFxCall(loopCall)).toMatchObject({ name: "fx__settings_set", args: { key: "theme", value: "dark" } });
    // Codex: `exec`, raw script under another field.
    const codexCall = { ...execute(""), name: "exec", args: { input: "const r = await tools.mcp__fx__artifact_list({}); text(r);" } };
    expect(unwrapCodeModeFxCall(codexCall)?.name).toBe("fx__artifact_list");
    // A harness that names server tools `server_tool`.
    expect(singleFxToolIn("await tools.fx_thread_list({})")?.tool).toBe("thread_list");
  });

  it("never reads a shell command or an MCP tool's content as a script", () => {
    expect(unwrapCodeModeFxCall({ ...execute("await tools.fx.settings_get({})"), name: "bash" })).toBeNull();
    const artifact = { ...execute(""), name: "fx__artifact_create", args: { content: "await tools.fx.thread_list({})" } };
    expect(unwrapCodeModeFxCall(artifact)).toBeNull();
  });
});
