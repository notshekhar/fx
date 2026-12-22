/**
 * The agents' own subagents, end to end through oren's core: the child-session
 * traffic both adapters send once oren takes ACP `subagents`, replayed in the
 * shapes recorded from claude-agent-acp 0.118.1 and codex-acp 2.16.1
 * (2026-12-20), and what the person then sees — a `subagent` thread holding
 * the child's transcript, and a `task` row in the parent that links to it.
 */
import { describe, expect, test } from "bun:test";

import type { PromptResponse } from "@agentclientprotocol/sdk";
import type { TranscriptMessage, TranscriptPart } from "@oren/transcript";

import type { AgentEvents } from "../acp/connection.js";
import type { OrenCore } from "./index.js";
import { harness, newThread, update } from "./testing.js";

const CHILD = "child-1";
const PROMPT = "Read a.txt and b.txt and report their contents.";
const REPORT = "a.txt: hello\nb.txt: world";

/** Claude: the announcement carries the title, agent type and state; prompt and report go to both sessions. */
async function claudeRun(events: AgentEvents, acp: string): Promise<void> {
  update(acp, events, {
    sessionUpdate: "subagent_update",
    sessionId: CHILD,
    title: "Read a.txt and b.txt",
    description: "general-purpose",
    capabilities: { cancel: {} },
    state: { state: "running" },
  });
  const down = { sessionUpdate: "session_message", messageId: "toolu_1", senderSessionId: acp, recipientSessionId: CHILD, content: [{ type: "text", text: PROMPT }] };
  update(acp, events, down);
  update(CHILD, events, down);
  update(CHILD, events, {
    sessionUpdate: "tool_call",
    toolCallId: "read-1",
    title: "Read a.txt",
    kind: "read",
    status: "pending",
    rawInput: { file_path: "/w/a.txt" },
    _meta: { claudeCode: { toolName: "Read", parentToolUseId: "toolu_1" } },
  });
  update(CHILD, events, { sessionUpdate: "tool_call_update", toolCallId: "read-1", status: "completed", rawOutput: "1\thello" });
  const up = { sessionUpdate: "session_message", messageId: "toolu_2", senderSessionId: CHILD, recipientSessionId: acp, content: [{ type: "text", text: REPORT }] };
  update(CHILD, events, up);
  update(acp, events, up);
  update(acp, events, { sessionUpdate: "subagent_update", sessionId: CHILD, state: { state: "idle", stopReason: "end_turn" } });
}

/** Codex: the title comes first and the state after; the prompt carries no text, the report only reaches the parent. */
async function codexRun(events: AgentEvents, acp: string): Promise<void> {
  update(acp, events, { sessionUpdate: "subagent_update", sessionId: CHILD, capabilities: {}, title: "Read files" });
  update(acp, events, { sessionUpdate: "session_message", messageId: "call_1:to:x", senderSessionId: acp, recipientSessionId: CHILD });
  update(acp, events, { sessionUpdate: "subagent_update", sessionId: CHILD, state: { state: "running" } });
  update(CHILD, events, {
    sessionUpdate: "tool_call",
    toolCallId: "exec-1",
    name: "exec_command",
    kind: "execute",
    title: "cat a.txt b.txt",
    status: "in_progress",
    rawInput: { command: "/bin/zsh -lc 'cat a.txt b.txt'" },
  });
  update(CHILD, events, { sessionUpdate: "tool_call_update", toolCallId: "exec-1", status: "completed", rawOutput: "hello\nworld\n" });
  update(CHILD, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: REPORT } });
  update(acp, events, { sessionUpdate: "subagent_update", sessionId: CHILD, state: { state: "idle", stopReason: "end_turn" } });
  update(acp, events, { sessionUpdate: "session_message", messageId: "amsg_2", senderSessionId: CHILD, recipientSessionId: acp, content: [{ type: "text", text: REPORT }] });
}

function parentScript(run: (events: AgentEvents, acp: string) => Promise<void>) {
  return async (events: AgentEvents, acp: string): Promise<PromptResponse> => {
    await run(events, acp);
    update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Done." } });
    return { stopReason: "end_turn" };
  };
}

async function messages(core: OrenCore, sessionId: string): Promise<TranscriptMessage[]> {
  return ((await core.call("session.messages", { sessionId })) as { messages: TranscriptMessage[] }).messages;
}

async function childThreadOf(core: OrenCore, parentId: string) {
  const rows = (await core.call("session.list", {})) as { id: string; parentId?: string; threadKind?: string; name?: string; running: boolean }[];
  return rows.find((row) => row.parentId === parentId && row.threadKind === "subagent");
}

type TaskPart = Extract<TranscriptPart, { toolName: string }>;

function taskOf(message: TranscriptMessage | undefined): TaskPart | undefined {
  return message?.parts.find((part): part is TaskPart => "toolName" in part && part.toolName === "task");
}

describe("native subagents", () => {
  test("Claude's subagent becomes a read-only child thread, and the parent's task row mirrors it and links to it", async () => {
    const { core, ended } = harness(parentScript(claudeRun));
    const parent = await newThread(core);
    const done = ended(parent);
    await core.call("session.send", { sessionId: parent, input: "use a subagent" });
    await done;

    const child = await childThreadOf(core, parent);
    expect(child).toMatchObject({ name: "Read a.txt and b.txt", running: false });

    const [prompt, reply] = await messages(core, child!.id);
    expect(prompt).toMatchObject({ role: "user" });
    expect(JSON.stringify(prompt)).toContain(PROMPT);
    expect(taskOf(reply)).toBeUndefined();
    expect(reply?.parts.some((part) => "toolName" in part && part.toolName === "read" && part.state === "output-available")).toBe(true);

    const task = taskOf((await messages(core, parent)).at(-1));
    expect(task).toMatchObject({
      state: "output-available",
      output: REPORT,
      input: { description: "Read a.txt and b.txt", agent: "general-purpose", prompt: PROMPT, threadId: child!.id },
      subagent: { finished: true, steps: [{ type: "tool", name: "read" }] },
    });
    await core.stop();
  });

  test("Codex's subagent, hidden without the capability, shows the same way with its report as the result", async () => {
    const { core, ended } = harness(parentScript(codexRun));
    const parent = await newThread(core);
    const done = ended(parent);
    await core.call("session.send", { sessionId: parent, input: "spawn one" });
    await done;

    const child = await childThreadOf(core, parent);
    expect(child?.name).toBe("Read files");
    const [reply] = await messages(core, child!.id);
    expect(reply?.parts.map((part) => part.type)).toEqual(["tool-bash", "text"]);

    const task = taskOf((await messages(core, parent)).at(-1));
    expect(task).toMatchObject({
      state: "output-available",
      output: REPORT,
      input: { description: "Read files", threadId: child!.id },
      subagent: { steps: [{ type: "tool", name: "bash" }, { type: "text", text: REPORT }] },
    });
    await core.stop();
  });

  test("a subagent's thread takes no messages: its agent runs it", async () => {
    const { core, ended } = harness(parentScript(claudeRun));
    const parent = await newThread(core);
    const done = ended(parent);
    await core.call("session.send", { sessionId: parent, input: "use a subagent" });
    await done;
    const child = await childThreadOf(core, parent);
    await expect(core.call("session.send", { sessionId: child!.id, input: "hi" })).rejects.toThrow(/run by the agent/);
    await core.stop();
  });

  test("what a subagent asks shows in the parent thread, where the person is", async () => {
    let answer: unknown;
    const { core, ended } = harness(async (events, acp) => {
      update(acp, events, { sessionUpdate: "subagent_update", sessionId: CHILD, title: "Clean", state: { state: "running" } });
      answer = await events.requestPermission(
        {
          sessionId: CHILD,
          toolCall: { toolCallId: "t1", title: "rm -rf build", kind: "execute", rawInput: { command: "rm -rf build" } },
          options: [{ optionId: "yes", name: "Yes", kind: "allow_once" }],
        },
        new AbortController().signal,
      );
      update(acp, events, { sessionUpdate: "subagent_update", sessionId: CHILD, state: { state: "idle", stopReason: "end_turn" } });
      return { stopReason: "end_turn" };
    });
    const parent = await newThread(core);
    const done = ended(parent);
    await core.call("session.send", { sessionId: parent, input: "clean up" });
    await Bun.sleep(5);
    const prompts = (await core.call("session.prompts", { sessionId: parent })) as { id: string }[];
    expect(prompts).toHaveLength(1);
    await core.call("session.respond", { promptId: prompts[0]!.id, optionId: "yes" });
    await done;
    expect(answer).toEqual({ outcome: { outcome: "selected", optionId: "yes" } });
    await core.stop();
  });

  test("stopping the parent stops the subagents it started, and their rows end as interrupted", async () => {
    let release: () => void = () => {};
    const { core, agents, ended } = harness(async (events, acp) => {
      update(acp, events, { sessionUpdate: "subagent_update", sessionId: CHILD, title: "Slow", state: { state: "running" } });
      await new Promise<void>((resolve) => (release = resolve));
      update(acp, events, { sessionUpdate: "subagent_update", sessionId: CHILD, state: { state: "idle", stopReason: "cancelled" } });
      return { stopReason: "cancelled" };
    });
    const parent = await newThread(core);
    const done = ended(parent);
    await core.call("session.send", { sessionId: parent, input: "go" });
    await Bun.sleep(5);
    expect((await childThreadOf(core, parent))?.running).toBe(true);
    const stopped = core.call("session.cancel", { sessionId: parent });
    release();
    await stopped;
    await done;
    expect(agents[0]?.calls).toContain(`cancel ${CHILD}`);
    expect((await childThreadOf(core, parent))?.running).toBe(false);
    expect(taskOf((await messages(core, parent)).at(-1))).toMatchObject({ state: "output-error", errorText: "Interrupted" });
    await core.stop();
  });
});
