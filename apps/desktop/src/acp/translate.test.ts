/**
 * Replays updates recorded from the real adapters (claude-agent-acp 0.118.1
 * and codex-acp 2.16.1, one `ls -la` + read turn each, 2026-12-18) through
 * the translator and loop's own reducer, and checks the thread that results.
 */
import { describe, expect, test } from "bun:test";
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import { applyEvents, emptyTranscript, isToolPart, type TranscriptEvent } from "@oren/transcript";

import { TurnTranslator } from "./translate.js";

function run(updates: readonly unknown[]): { events: TranscriptEvent[]; parts: unknown[] } {
  const translator = new TurnTranslator();
  const events = [
    ...updates.flatMap((update) => translator.translate(update as SessionUpdate)),
    ...translator.finish(),
  ];
  const transcript = applyEvents(emptyTranscript(), [
    { type: "user-message", data: { id: "u1", text: "go", ts: 1 } },
    ...events,
    { type: "finish" },
    { type: "session-running", data: { running: false } },
  ]);
  return { events, parts: transcript.messages[1]?.parts ?? [] };
}

const claudeBash = "toolu_bash";
const claudeRead = "toolu_read";
const claudeMeta = (toolName: string) => ({ claudeCode: { toolName } });

const CLAUDE_TURN = [
  { sessionUpdate: "tool_call", toolCallId: claudeBash, title: "Terminal", name: "Bash", kind: "execute", status: "pending", content: [], rawInput: {}, _meta: claudeMeta("Bash") },
  { sessionUpdate: "tool_call_update", toolCallId: claudeBash, title: "ls -la", rawInput: { command: "ls -la" }, _meta: claudeMeta("Bash") },
  { sessionUpdate: "tool_call_update", toolCallId: claudeBash, content: [{ type: "content", content: { type: "text", text: "List files" } }], rawInput: { command: "ls -la", description: "List files" }, _meta: claudeMeta("Bash") },
  { sessionUpdate: "tool_call", toolCallId: claudeRead, title: "Read File", name: "Read", kind: "read", status: "pending", content: [], locations: [], rawInput: {}, _meta: claudeMeta("Read") },
  { sessionUpdate: "tool_call_update", toolCallId: claudeRead, title: "Read /w/note.txt", locations: [{ path: "/w/note.txt", line: 1 }], rawInput: { file_path: "/w/note.txt" }, _meta: claudeMeta("Read") },
  { sessionUpdate: "tool_call_update", toolCallId: claudeRead, status: "completed", content: [{ type: "content", content: { type: "text", text: "```\n1\thello\n```" } }], rawOutput: "1\thello\n", _meta: claudeMeta("Read") },
  { sessionUpdate: "tool_call_update", toolCallId: claudeBash, status: "completed", content: [{ type: "content", content: { type: "text", text: "```console\nnote.txt\n```" } }], rawOutput: "note.txt", _meta: claudeMeta("Bash") },
  { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Both done." } },
  { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "The folder holds " }, messageId: "m1" },
  { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "`note.txt`." }, messageId: "m1" },
  { sessionUpdate: "usage_update", used: 28118, size: 1000000, cost: { amount: 0.004, currency: "USD" } },
];

const codexExec = "exec-1";
const CODEX_TURN = [
  { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "I’ll list it." } },
  {
    sessionUpdate: "tool_call",
    toolCallId: codexExec,
    title: "ls -la && sed -n '1,120p' note.txt",
    name: "exec_command",
    kind: "execute",
    status: "in_progress",
    content: [{ terminalId: codexExec, type: "terminal" }],
    rawInput: { command: `/bin/zsh -lc "ls -la && sed -n '1,120p' note.txt"`, cwd: "/w" },
  },
  {
    sessionUpdate: "tool_call_update",
    toolCallId: codexExec,
    status: "completed",
    _meta: { terminal_output_delta: { data: "note.txt\nhello\n", terminal_id: codexExec }, terminal_exit: { exit_code: 0 } },
  },
  { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "It says hello." } },
];

describe("TurnTranslator", () => {
  test("a Claude turn draws as loop's bash and read rows, then the reasoning and the reply", () => {
    const { parts } = run(CLAUDE_TURN);
    expect(parts).toMatchObject([
      { type: "tool-bash", toolName: "bash", state: "output-available", input: { command: "ls -la", description: "List files" }, output: "note.txt" },
      { type: "tool-read", toolName: "read", state: "output-available", input: { path: "/w/note.txt" }, output: "1\thello\n" },
      { type: "reasoning", text: "Both done.", state: "done" },
      { type: "text", text: "The folder holds `note.txt`.", state: "done" },
    ]);
  });

  test("Claude's input arriving in two updates is reported once, then as an update", () => {
    const { events } = run(CLAUDE_TURN.slice(0, 3));
    expect(events.map((e) => e.type)).toEqual(["tool-input-start", "tool-call", "tool-input-updated"]);
  });

  test("a Codex command unwraps its shell and keeps the output it streamed", () => {
    const { parts } = run(CODEX_TURN);
    expect(parts).toMatchObject([
      { type: "text", text: "I’ll list it." },
      { type: "tool-bash", state: "output-available", input: { command: "ls -la && sed -n '1,120p' note.txt" }, output: "note.txt\nhello\n" },
      { type: "text", text: "It says hello." },
    ]);
  });

  test("a Codex MCP call is named and answered as Claude's is, so oren's own tools draw the same", () => {
    // codex-acp's McpToolReporter shape, as recorded from a real run.
    const { parts } = run([
      { sessionUpdate: "tool_call", toolCallId: "m", title: "oren: settings_set", kind: "execute", status: "in_progress", rawInput: { server: "oren", tool: "settings_set", arguments: { key: "theme", value: "dark" } } },
      { sessionUpdate: "tool_call_update", toolCallId: "m", status: "completed", rawOutput: { result: { content: [{ type: "text", text: '{"key":"theme","value":"dark"}' }], structuredContent: null, _meta: null }, error: null } },
      { sessionUpdate: "tool_call", toolCallId: "n", title: "oren: settings_get", kind: "execute", status: "in_progress", rawInput: { server: "oren", tool: "settings_get", arguments: {} } },
      { sessionUpdate: "tool_call_update", toolCallId: "n", status: "failed", rawOutput: { result: null, error: { message: "no such setting" } } },
    ] as SessionUpdate[]);
    expect(parts).toMatchObject([
      { type: "tool-oren__settings_set", state: "output-available", input: { key: "theme", value: "dark" }, output: '{"key":"theme","value":"dark"}' },
      { type: "tool-oren__settings_get", state: "output-error", errorText: "no such setting" },
    ]);
  });

  describe("two messages in one turn", () => {
    const says = (messageId: string | undefined, text: string) => ({ sessionUpdate: "agent_message_chunk", content: { type: "text", text }, ...(messageId ? { messageId } : {}) });
    const plan = { sessionUpdate: "plan", entries: [{ content: "Fix it", priority: "high", status: "completed" }] };
    const textsOf = (updates: readonly unknown[]) => (run(updates).parts as { type: string; text?: string }[]).flatMap((part) => (part.type === "text" ? [part.text] : []));

    test("the second starts its own paragraph", () => {
      expect(textsOf([says("m1", "Until "), says("m1", "you ask."), says("m2", "The "), says("m2", "session")])).toEqual(["Until you ask.\n\nThe session"]);
    });

    test("also when only the todo list changed in between", () => {
      expect(textsOf([says("m1", "One."), plan, says("m2", "Two.")])).toEqual(["One.\n\nTwo."]);
    });

    test("a tool between them already parts them, so nothing is added", () => {
      const call = { sessionUpdate: "tool_call", toolCallId: "t", title: "ls", kind: "execute", status: "completed", rawInput: { command: "ls" } };
      expect(textsOf([says("m1", "One."), call, says("m2", "Two.")])).toEqual(["One.", "Two."]);
    });

    test("an agent that names no messages keeps its text as sent", () => {
      expect(textsOf([says(undefined, "One "), says(undefined, "two")])).toEqual(["One two"]);
    });
  });

  test("a call the turn never finished is drawn as interrupted", () => {
    const { parts } = run(CLAUDE_TURN.slice(0, 2));
    const tool = (parts as Parameters<typeof isToolPart>[0][]).find(isToolPart);
    expect(tool).toMatchObject({ state: "output-error", errorText: "Interrupted" });
  });

  test("a failed call is an error row, and a plan replaces the todo list", () => {
    const translator = new TurnTranslator();
    const events = [
      ...translator.translate({ sessionUpdate: "tool_call", toolCallId: "t", title: "rm x", kind: "execute", status: "failed", rawInput: { command: "rm x" }, rawOutput: "denied" } as SessionUpdate),
      ...translator.translate({ sessionUpdate: "plan", entries: [{ content: "Fix it", priority: "high", status: "in_progress" }] } as SessionUpdate),
    ];
    expect(events).toContainEqual({ type: "tool-error", data: { toolCallId: "t", error: "denied" } });
    expect(events).toContainEqual({ type: "todo-update", data: { items: [{ content: "Fix it", status: "in_progress" }] } });
  });

  test("Codex's image tool, which has only a title, gets a name the window knows it by", () => {
    const [call] = new TurnTranslator().translate({ sessionUpdate: "tool_call", toolCallId: "i", title: "Image generation", kind: "other", status: "in_progress", rawInput: { id: "i" } } as SessionUpdate);
    expect(call).toMatchObject({ data: { toolName: "image_generation" } });
  });

  test("an ACP diff is an edit of its file, or a write when it has no old text", () => {
    const translator = new TurnTranslator();
    const edit = translator.translate({
      sessionUpdate: "tool_call",
      toolCallId: "e",
      title: "Edit a.ts",
      kind: "edit",
      status: "completed",
      content: [{ type: "diff", path: "/w/a.ts", oldText: "a", newText: "b" }],
    } as SessionUpdate);
    const write = translator.translate({
      sessionUpdate: "tool_call",
      toolCallId: "w",
      title: "Write b.ts",
      kind: "edit",
      status: "completed",
      content: [{ type: "diff", path: "/w/b.ts", newText: "new" }],
    } as SessionUpdate);
    expect(edit).toContainEqual({ type: "tool-call", data: { toolCallId: "e", toolName: "edit", input: { path: "/w/a.ts", edits: [{ oldText: "a", newText: "b" }] } } });
    expect(write).toContainEqual({ type: "tool-call", data: { toolCallId: "w", toolName: "write", input: { path: "/w/b.ts", content: "new" } } });
  });
});
