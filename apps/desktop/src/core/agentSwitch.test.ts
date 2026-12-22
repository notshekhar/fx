/**
 * Switching a thread's agent between turns, at the core's seam: each agent
 * keeps its own session, and whatever a session missed rides ahead of its
 * next prompt (handoff.ts) — a fake agent per agent id underneath.
 */
import { describe, expect, test } from "bun:test";
import type { ContentBlock } from "@agentclientprotocol/sdk";

import type { TranscriptMessage } from "@oren/transcript";

import { harness, newThread, replyScript } from "./testing.js";
import type { OrenCore } from "./index.js";

const textOf = (block: ContentBlock | undefined) => (block?.type === "text" ? block.text : "");

async function handoffRows(core: OrenCore, sessionId: string): Promise<unknown[]> {
  const { messages } = (await core.call("session.messages", { sessionId })) as { messages: TranscriptMessage[] };
  return messages.flatMap((message) => message.parts.flatMap((part) => (part.type === "data-handoff" ? [part.data] : [])));
}

async function send(core: OrenCore, ended: (id: string) => Promise<void>, sessionId: string, input: string, model?: string): Promise<void> {
  const done = ended(sessionId);
  await core.call("session.send", { sessionId, input, ...(model ? { model } : {}) });
  await done;
}

describe("switching agents", () => {
  test("the new agent hears the conversation so far, and the old one resumes its own session with only what it missed", async () => {
    const { core, agents, ended } = harness(replyScript);
    const id = await newThread(core);
    await send(core, ended, id, "first question");
    const [claude] = agents;

    await send(core, ended, id, "second question", "codex/default");
    const codex = agents[1]!;
    expect(codex.calls[0]).toBe("newSession");
    expect(textOf(codex.lastPrompt[0])).toContain("User: first question\n\nAssistant: Hi there.");
    expect(textOf(codex.lastPrompt.at(-1))).toBe("second question");

    await send(core, ended, id, "third question", "claude-code/default");
    expect(claude!.calls).toContain("reopen acp-1");
    expect(claude!.calls.filter((call) => call === "newSession")).toHaveLength(1);
    const missed = textOf(claude!.lastPrompt[0]);
    expect(missed).toStartWith("Another agent answered in this thread since your last turn.");
    expect(missed).toContain("User: second question\n\nAssistant: Hi there.");
    expect(missed).not.toContain("first question");

    // Caught up: the next turn carries nothing extra.
    await send(core, ended, id, "fourth question");
    expect(claude!.lastPrompt).toEqual([{ type: "text", text: "fourth question" }]);
    await core.stop();
  });

  test("each reply that carried a handoff shows what it covered, and who from", async () => {
    const { core, ended } = harness(replyScript);
    const id = await newThread(core);
    await send(core, ended, id, "first question");
    await send(core, ended, id, "second question", "codex/default");
    await send(core, ended, id, "third question", "claude-code/default");
    await send(core, ended, id, "fourth question");
    expect(await handoffRows(core, id)).toEqual([
      { kind: "full", from: ["claude-code"], to: "codex", messages: 2, omitted: 0, summary: false },
      { kind: "delta", from: ["codex"], to: "claude-code", messages: 2, omitted: 0, summary: false },
    ]);
    await core.stop();
  });

  test("an agent whose session can't be resumed hears the whole conversation in a new one", async () => {
    const first = harness(replyScript);
    const id = await newThread(first.core);
    await send(first.core, first.ended, id, "first question");
    await first.core.stop();

    // oren restarted and the agent lost the session (or its server was down).
    const second = harness(replyScript, first.path, { configure: (agent) => (agent.refuseReopen = true) });
    await send(second.core, second.ended, id, "second question");
    const [agent] = second.agents;
    expect(agent!.calls.slice(0, 2)).toEqual(["reopen acp-1", "newSession"]);
    expect(textOf(agent!.lastPrompt[0])).toStartWith("This thread's conversation so far is below.");
    expect(textOf(agent!.lastPrompt[0])).toContain("User: first question\n\nAssistant: Hi there.");
    await second.core.stop();
  });
});
