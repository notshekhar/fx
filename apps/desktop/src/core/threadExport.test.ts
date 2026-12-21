/**
 * Downloading a thread: `session.export` writes the conversation as Markdown
 * into the downloads folder, never over a file already there.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { basename, dirname } from "node:path";

import type { PromptResponse } from "@agentclientprotocol/sdk";

import { harness, newThread, update, type Script } from "./testing.js";

const toolScript: Script = async (events, acp) => {
  update(acp, events, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "private musing" } });
  update(acp, events, {
    sessionUpdate: "tool_call",
    toolCallId: "t1",
    title: "ls",
    kind: "execute",
    status: "pending",
    rawInput: { command: "ls -la" },
  });
  update(acp, events, { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed", rawOutput: "a.txt\nb.txt" });
  update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Two files." } });
  return { stopReason: "end_turn" } as PromptResponse;
};

async function exportOf(core: Awaited<ReturnType<typeof harness>>["core"], sessionId: string): Promise<string> {
  return ((await core.call("session.export", { sessionId })) as { path: string }).path;
}

describe("session.export", () => {
  test("writes the conversation, with tool calls folded and thinking left out", async () => {
    const { core, ended } = harness(toolScript);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "What is here?" });
    await done;

    const path = await exportOf(core, id);
    const text = readFileSync(path, "utf8");
    expect(basename(dirname(path))).toBe("downloads");
    expect(text).toContain("## You\n\nWhat is here?");
    expect(text).toContain("Two files.");
    expect(text).toContain("<code>ls -la</code>");
    expect(text).toContain("a.txt\nb.txt");
    expect(text).not.toContain("private musing");
    await core.stop();
  });

  test("a second download of the same thread gets its own file", async () => {
    const { core } = harness(toolScript);
    const id = await newThread(core);
    const first = await exportOf(core, id);
    const second = await exportOf(core, id);
    expect(second).not.toBe(first);
    expect(basename(second)).toMatch(/-2\.md$/);
    await core.stop();
  });
});
