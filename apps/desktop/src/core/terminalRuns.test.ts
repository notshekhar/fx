/** Commands the person runs with `!cmd`: a row the thread keeps, and nothing any agent hears about. */
import { describe, expect, test } from "bun:test";

import type { TerminalPart, TranscriptMessage } from "@oren/transcript";

import type { OrenCore } from "./index.js";
import { harness, newThread, replyScript, waitFor, type Script } from "./testing.js";

const run = (core: OrenCore, sessionId: string, terminalId: string, command: string) =>
  core.call("session.noteTerminal", { sessionId, terminalId, command });

async function messagesOf(core: OrenCore, sessionId: string): Promise<TranscriptMessage[]> {
  return ((await core.call("session.messages", { sessionId })) as { messages: TranscriptMessage[] }).messages;
}

const row = (terminalId: string, command: string): TerminalPart => ({ type: "data-terminal", data: { terminalId, command } });

describe("a command run in the thread's terminal", () => {
  test("starts a thread, names it, and is still there after a restart", async () => {
    const first = harness(replyScript);
    const id = await newThread(first.core);
    await run(first.core, id, "run-1", "bun test");
    await first.core.stop();
    const { core } = harness(replyScript, first.path);
    const messages = await messagesOf(core, id);
    expect(messages.map((message) => [message.role, message.parts])).toEqual([["system", [row("run-1", "bun test")]]]);
    expect(await core.call("session.get", { sessionId: id })).toMatchObject({ firstUserMessage: "!bun test", running: false });
    await core.stop();
  });

  test("the agent's next message carries nothing extra", async () => {
    const { core, agents, ended } = harness(replyScript);
    const id = await newThread(core);
    await run(core, id, "run-1", "git status");
    for (const [input, terminalId] of [["first", "run-2"], ["second", "run-3"]] as const) {
      const done = ended(id);
      await core.call("session.send", { sessionId: id, input });
      await done;
      expect(agents[0]!.lastPrompt).toEqual([{ type: "text", text: input }]);
      await run(core, id, terminalId, "git status");
    }
    await core.stop();
  });

  test("while a reply is written it sits inside it, and the turn goes on", async () => {
    const { promise: held, resolve: finish } = Promise.withResolvers<void>();
    const paused: Script = async (events, acp) => {
      events.update({ sessionId: acp, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Before." } } });
      await held;
      return replyScript(events, acp, "");
    };
    const { core, ended } = harness(paused);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "go" });
    while (!JSON.stringify(await messagesOf(core, id)).includes("Before.")) await Bun.sleep(5);
    await run(core, id, "run-1", "ls");
    finish();
    await done;
    const reply = (await messagesOf(core, id)).at(-1)!;
    expect(reply.role).toBe("assistant");
    expect(reply.parts.map((part) => (part.type === "text" ? part.text : part.type))).toEqual(["Before.", "data-terminal", "Hi there."]);
    await core.stop();
  });

  test("a message no agent answered still goes back to the input when a command ran after it", async () => {
    const silent: Script = () => new Promise(() => {});
    const { core, agents } = harness(silent);
    const id = await newThread(core);
    await core.call("session.send", { sessionId: id, input: "one", messageId: "m-1" });
    await waitFor(() => agents[0]?.calls.some((call) => call.startsWith("prompt")) === true);
    await run(core, id, "run-1", "ls");
    expect(await core.call("session.cancel", { sessionId: id, takeBack: true })).toEqual({ ok: true, takenBack: [{ id: "m-1", text: "one" }] });
    await core.stop();
  });
});
