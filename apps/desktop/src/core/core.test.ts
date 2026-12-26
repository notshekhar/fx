/**
 * oren core end to end at its seam: loop RPC in, `session.event`s out, an
 * agent faked at the ACP boundary and a real database in a temp folder.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import type { PromptResponse, SessionConfigOption } from "@agentclientprotocol/sdk";
import { TRANSCRIPT_FORMAT, type TranscriptMessage } from "@oren/transcript";

import type { AgentEvents } from "../acp/connection.js";
import { openStore } from "../store/index.js";
import { combineQueued } from "./promptBlocks.js";
import { FakeAgent, harness, MODE_OPTION, MODEL_OPTION, newThread, replyScript, update, type Script } from "./testing.js";

describe("OrenCore", () => {
  test("a turn streams loop events between running true and false, and is stored with its format", async () => {
    const { core, notes, agents, ended } = harness(replyScript);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hello", model: "claude-code/haiku" });
    await done;

    const parts = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { part: { type: string } }).part.type);
    expect(parts).toEqual([
      "session-running",
      "user-message",
      "text-delta",
      "text-delta",
      "context-usage",
      "turn-tokens",
      "finish",
      "session-running",
    ]);
    const seqs = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { seq: number }).seq);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(agents[0]?.calls).toEqual(["newSession", "set model=haiku", "prompt acp-1"]);

    const view = (await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[]; seq: number; name: string; model: string };
    expect(view.seq).toBe(8);
    expect(view.name).toBe("Greeting");
    expect(view.model).toBe("claude-code/haiku");
    expect(view.messages.map((m) => [m.role, m.metadata.format])).toEqual([
      ["user", TRANSCRIPT_FORMAT],
      ["assistant", TRANSCRIPT_FORMAT],
    ]);
    expect(view.messages[1]?.parts).toMatchObject([{ type: "text", text: "Hi there.", state: "done" }]);
    await core.stop();
  });

  test("a thread's picks are saved on its row as they change, and survive a restart", async () => {
    const first = harness(replyScript);
    const id = await newThread(first.core);
    const choices = {
      model: "claude-code/opus",
      options: [
        { id: "thinking", value: "high" },
        { id: "agent", value: "mode:bypassPermissions" },
        { id: "fastMode", value: true },
      ],
    };
    await first.core.call("session.setChoices", { sessionId: id, ...choices });
    await first.core.stop();

    const second = harness(replyScript, first.path);
    const view = (await second.core.call("session.messages", { sessionId: id })) as { choices?: unknown };
    expect(view.choices).toEqual(choices);
    const rows = (await second.core.call("session.list", {})) as { id: string; choices?: unknown }[];
    expect(rows.find((row) => row.id === id)?.choices).toEqual(choices);
    await expect(second.core.call("session.setChoices", { sessionId: id, model: "opus" })).rejects.toThrow();
  });

  test("a restarted core keeps the thread, its seq and its cost, and re-opens the agent's session", async () => {
    const first = harness(replyScript);
    const id = await newThread(first.core);
    const done = first.ended(id);
    await first.core.call("session.send", { sessionId: id, input: "hello" });
    await done;
    await first.core.stop();

    const second = harness(replyScript, first.path);
    const view = (await second.core.call("session.messages", { sessionId: id })) as {
      messages: unknown[];
      seq: number;
      context?: unknown;
    };
    expect(view.messages).toHaveLength(2);
    expect(view.seq).toBe(8);
    // The context ring's reading survives the restart, from the thread's row,
    // with the last turn's token counts.
    expect(view.context).toEqual({
      agent: "claude-code",
      used: 10,
      size: 100,
      lastTurn: { input: 7, output: 3, cacheRead: 2, cacheWrite: 0, reasoning: 0 },
    });

    const doneAgain = second.ended(id);
    await second.core.call("session.send", { sessionId: id, input: "again" });
    await doneAgain;
    const seqs = second.notes.filter((n) => n.method === "session.event").map((n) => (n.params as { seq: number }).seq);
    expect(seqs[0]).toBe(9);
    expect(second.agents[0]?.calls[0]).toBe("reopen acp-1");

    const usage = openStore(first.path);
    // The re-opened session still says $0.25 in all, so its second turn cost nothing more.
    expect(usage.usage.totals()).toMatchObject([{ agent: "claude-code", turns: 2, inputTokens: 14, costUsd: 0.25 }]);
    usage.db.close();
    await second.core.stop();
  });

  test("a send while a turn runs is steered into it, queued until the agent's next step reads it", async () => {
    let next: () => void = () => {};
    const step = () => new Promise<void>((resolve) => (next = resolve));
    const { core, notes, agents, ended } = harness(async (events, acp) => {
      update(acp, events, { sessionUpdate: "agent_message_chunk", messageId: "m1", content: { type: "text", text: "Working" } });
      await step();
      // The agent's next step, which has read the steered message: a new reply id.
      update(acp, events, { sessionUpdate: "agent_message_chunk", messageId: "m2", content: { type: "text", text: "Also done" } });
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "one", messageId: "client-1" });
    await Bun.sleep(5);
    agents[0]!.canSteer = true;
    expect(await core.call("session.send", { sessionId: id, input: "two", messageId: "client-2" })).toEqual({ ok: true, queued: true });
    await Bun.sleep(0);
    expect(agents[0]?.steered).toEqual(["acp-1 two"]);
    const parts = () =>
      notes.filter((n) => n.method === "session.event").map((n) => (n.params as { part: { type: string; data?: { id?: string } } }).part);
    expect(parts().filter((part) => part.type === "user-queued")).toMatchObject([{ data: { id: "client-2" } }]);
    next();
    await done;
    expect(parts().map((part) => part.type)).toEqual([
      "session-running",
      "user-message",
      "text-delta",
      "user-queued",
      "user-message",
      "text-delta",
      "finish",
      "session-running",
    ]);
    const view = (await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[] };
    expect(view.messages.map((m) => [m.role, m.id])).toEqual([
      ["user", "client-1"],
      ["assistant", "client-1:reply"],
      ["user", "client-2"],
      ["assistant", "client-2:reply"],
    ]);
    await core.stop();
  });

  test("images placed in the text reach the agent where they stand", async () => {
    const { core, agents, ended } = harness(async () => ({ stopReason: "end_turn" }));
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", {
      sessionId: id,
      input: "compare this with that",
      images: [
        { data: "QQ==", mediaType: "image/png", at: 12 },
        { data: "Qg==", mediaType: "image/png", at: 22 },
        { data: "Qw==", mediaType: "image/png" },
      ],
    });
    await done;
    expect(agents[0]?.lastPrompt.map((block) => (block.type === "text" ? block.text : block.type === "image" ? block.data : ""))).toEqual([
      "Qw==",
      "compare this",
      "QQ==",
      " with that",
      "Qg==",
    ]);
    await core.stop();
  });

  test("an agent that can't steer gets a message sent mid-turn as the next turn", async () => {
    let finish: () => void = () => {};
    let prompts = 0;
    const { core, notes, agents } = harness(async () => {
      if (++prompts === 1) await new Promise<void>((resolve) => (finish = resolve));
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    await core.call("session.send", { sessionId: id, input: "one" });
    await Bun.sleep(5);
    expect(await core.call("session.send", { sessionId: id, input: "two", messageId: "client-2" })).toEqual({ ok: true, queued: true });
    expect(agents[0]?.steered).toEqual([]);
    finish();
    for (let i = 0; i < 50 && prompts < 2; i++) await Bun.sleep(2);
    expect(agents[0]?.calls.filter((call) => call.startsWith("prompt"))).toEqual(["prompt acp-1", "prompt acp-1"]);
    const types = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { part: { type: string } }).part.type);
    expect(types.indexOf("user-queued")).toBeLessThan(types.lastIndexOf("user-message"));
    await core.stop();
  });

  test("stopping a turn drops what was queued behind it", async () => {
    let finish: () => void = () => {};
    const { core, notes, ended } = harness(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return { stopReason: "cancelled" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "one" });
    await Bun.sleep(5);
    await core.call("session.send", { sessionId: id, input: "two", messageId: "client-2" });
    await core.call("session.cancel", { sessionId: id });
    finish();
    await done;
    await Bun.sleep(5);
    const parts = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { part: { type: string } }).part.type);
    expect(parts).toContain("user-queued-drop");
    expect(parts.filter((type) => type === "user-message")).toHaveLength(1);
    await core.stop();
  });

  test("a message stopped before the agent answered comes back, with the queue, and leaves the thread", async () => {
    let finish: () => void = () => {};
    const prompts: string[] = [];
    const { core, agents, ended } = harness(async (events, acp, prompt) => {
      prompts.push(prompt);
      if (prompt.includes("one")) {
        update(acp, events, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "hm" } });
        await new Promise<void>((resolve) => (finish = resolve));
        return { stopReason: "cancelled" };
      }
      update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hello" } });
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const first = ended(id);
    await core.call("session.send", { sessionId: id, input: "zero" });
    await first;
    await core.call("session.send", { sessionId: id, input: "one", messageId: "client-1" });
    await Bun.sleep(5);
    await core.call("session.send", { sessionId: id, input: "two", messageId: "client-2" });
    const stopped = core.call("session.cancel", { sessionId: id, takeBack: true });
    finish();
    expect(await stopped).toEqual({
      ok: true,
      takenBack: [
        { id: "client-1", text: "one" },
        { id: "client-2", text: "two" },
      ],
    });
    const messages = async () => ((await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[] }).messages;
    expect((await messages()).map((message) => message.role)).toEqual(["user", "assistant"]);
    // The agent saw everything that is left, so nothing is handed over again.
    const again = ended(id);
    await core.call("session.send", { sessionId: id, input: "three" });
    await again;
    expect(prompts.at(-1)).toBe("three");
    expect(agents).toHaveLength(1);
    await core.stop();
  });

  test("a message the agent has begun to answer stays when it is stopped", async () => {
    let finish: () => void = () => {};
    const { core } = harness(async (events, acp) => {
      update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Well" } });
      await new Promise<void>((resolve) => (finish = resolve));
      return { stopReason: "cancelled" };
    });
    const id = await newThread(core);
    await core.call("session.send", { sessionId: id, input: "one" });
    await Bun.sleep(5);
    const stopped = core.call("session.cancel", { sessionId: id, takeBack: true });
    finish();
    expect(await stopped).toEqual({ ok: true, takenBack: [] });
    const { messages } = (await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[] };
    expect(messages).toHaveLength(2);
    await core.stop();
  });

  test("a message sent while a stop is finishing is not taken back with it", async () => {
    const finish: (() => void)[] = [];
    const { core } = harness(async () => {
      await new Promise<void>((resolve) => finish.push(resolve));
      return { stopReason: "cancelled" };
    });
    const id = await newThread(core);
    await core.call("session.send", { sessionId: id, input: "one", messageId: "client-1" });
    await Bun.sleep(5);
    const stopped = core.call("session.cancel", { sessionId: id, takeBack: true });
    await core.call("session.send", { sessionId: id, input: "two", messageId: "client-2" });
    finish[0]!();
    expect(await stopped).toEqual({ ok: true, takenBack: [] });
    const { messages } = (await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[] };
    expect(messages.at(-1)?.id === "client-2" || messages.at(-2)?.id === "client-2").toBe(true);
    await Bun.sleep(5);
    finish[1]?.();
    await core.stop();
  });

  test("a turn stopped while the agent was still starting never reaches it", async () => {
    let opened: () => void = () => {};
    const prompts: string[] = [];
    const { core, ended } = harness(
      async (_events, _acp, prompt) => {
        prompts.push(prompt);
        return { stopReason: "end_turn" };
      },
      undefined,
      {
        configure: (agent) => {
          const open = agent.newSession.bind(agent);
          agent.newSession = async (...args) => {
            await new Promise<void>((resolve) => (opened = resolve));
            return open(...args);
          };
        },
      },
    );
    const id = await newThread(core);
    await core.call("session.send", { sessionId: id, input: "one", messageId: "client-1" });
    await Bun.sleep(5);
    expect(await core.call("session.cancel", { sessionId: id, takeBack: true })).toEqual({ ok: true, takenBack: [{ id: "client-1", text: "one" }] });
    const next = ended(id);
    await core.call("session.send", { sessionId: id, input: "two" });
    opened();
    await next;
    expect(prompts).toEqual(["two"]);
    await core.stop();
  });

  test("interrupting with sendQueued stops the turn and sends the queue as one message", async () => {
    let finish: () => void = () => {};
    const prompts: string[] = [];
    const { core, notes, agents } = harness(async (_events, _acp, prompt) => {
      prompts.push(prompt);
      if (prompts.length === 1) {
        await new Promise<void>((resolve) => (finish = resolve));
        return { stopReason: "cancelled" };
      }
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    await core.call("session.send", { sessionId: id, input: "one" });
    await Bun.sleep(5);
    agents[0]!.canSteer = true;
    await core.call("session.send", { sessionId: id, input: "two", messageId: "client-2" });
    agents[0]!.canSteer = false;
    await core.call("session.send", { sessionId: id, input: "three", messageId: "client-3" });
    await Bun.sleep(0);
    await core.call("session.cancel", { sessionId: id, sendQueued: true });
    expect(agents[0]?.calls).toContain("cancel acp-1");
    finish();
    for (let i = 0; i < 50 && prompts.length < 2; i++) await Bun.sleep(2);
    await Bun.sleep(5);
    expect(prompts).toEqual(["one", "two\n\nthree"]);
    const parts = notes
      .filter((n) => n.method === "session.event")
      .map((n) => (n.params as { part: { type: string; data?: { id?: string; text?: string } } }).part);
    expect(parts.filter((part) => part.type === "user-queued-drop").map((part) => part.data?.id)).toEqual(["client-2", "client-3"]);
    expect(parts.filter((part) => part.type === "user-message").map((part) => part.data?.text)).toEqual(["one", "two\n\nthree"]);
    await core.stop();
  });

  test("combined queued messages keep each image where it stood", () => {
    const combined = combineQueued([
      { sessionId: "s", messageId: "a", input: "look here", images: [{ data: "A", mediaType: "image/png", at: 4 }], thinking: "low" },
      { sessionId: "s", messageId: "b", input: "and this", images: [{ data: "B", mediaType: "image/png" }], thinking: "high" },
    ]);
    expect(combined.input).toBe("look here\n\nand this");
    expect(combined.images).toEqual([
      { data: "A", mediaType: "image/png", at: 4 },
      { data: "B", mediaType: "image/png", at: 11 },
    ]);
    expect(combined.thinking).toBe("high");
    expect(combined.messageId).not.toBe("b");
  });

  test("a permission question keeps every option, and the answer returns the one picked", async () => {
    let answer: unknown;
    const { core, notes, ended } = harness(async (events, acp) => {
      answer = await events.requestPermission(
        {
          sessionId: acp,
          toolCall: { toolCallId: "t1", title: "rm -rf build", kind: "execute", rawInput: { command: "rm -rf build" } },
          // Two of one kind, as both adapters send: neither may be lost.
          options: [
            { optionId: "yes", name: "Yes", kind: "allow_once" },
            { optionId: "skip", name: "No, continue without running it", kind: "reject_once" },
            { optionId: "redirect", name: "No, and tell Codex what to do differently", kind: "reject_once" },
          ],
        },
        new AbortController().signal,
      );
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "clean" });
    await Bun.sleep(5);
    const prompts = (await core.call("session.prompts", { sessionId: id })) as { id: string; options: { optionId: string }[]; rawInput: unknown }[];
    expect(prompts).toHaveLength(1);
    expect(prompts[0]!.options.map((o) => o.optionId)).toEqual(["yes", "skip", "redirect"]);
    expect(prompts[0]!.rawInput).toEqual({ command: "rm -rf build" });
    await core.call("session.respond", { promptId: prompts[0]!.id, optionId: "redirect" });
    await done;
    expect(answer).toEqual({ outcome: { outcome: "selected", optionId: "redirect" } });
    const types = notes.map((n) => (n.params as { part?: { type: string } }).part?.type);
    expect(types).toContain("prompt");
    expect(types).toContain("prompt-settled");
    expect(await core.call("session.prompts", { sessionId: id })).toEqual([]);
    await core.stop();
  });

  test("images sent with a message are kept as files on the message, mid-turn ones too, and go with the thread", async () => {
    const attachmentsRoot = mkdtempSync(join(tmpdir(), "oren-attachments-"));
    let next: () => void = () => {};
    const { core, notes, agents, ended } = harness(
      async (events, acp) => {
        update(acp, events, { sessionUpdate: "agent_message_chunk", messageId: "m1", content: { type: "text", text: "Looking" } });
        await new Promise<void>((resolve) => (next = resolve));
        update(acp, events, { sessionUpdate: "agent_message_chunk", messageId: "m2", content: { type: "text", text: "Both seen" } });
        return { stopReason: "end_turn" };
      },
      undefined,
      { attachmentsRoot },
    );
    const png = Buffer.from("png bytes").toString("base64");
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "what is this?", messageId: "first", images: [{ data: png, mediaType: "image/png" }] });
    await Bun.sleep(5);
    agents[0]!.canSteer = true;
    await core.call("session.send", { sessionId: id, input: "and this", messageId: "second", images: [{ data: png, mediaType: "image/jpeg" }] });
    await Bun.sleep(0);
    next();
    await done;

    const first = join(attachmentsRoot, id.replace(/[^\w-]/g, "_"), "first-0.png");
    const second = join(attachmentsRoot, id.replace(/[^\w-]/g, "_"), "second-0.jpg");
    const parts = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { part: { type: string; data?: unknown } }).part);
    const sent = parts.filter((part) => part.type === "user-message" || part.type === "attached-images").map((part) => part.data);
    expect(sent).toMatchObject([{ id: "first" }, [first], { id: "second" }, [second]]);
    // Waiting its turn, it already shows its image.
    expect(parts.find((part) => part.type === "user-queued")?.data).toMatchObject({ id: "second", images: [second] });
    expect(readFileSync(first, "utf8")).toBe("png bytes");

    await core.call("session.delete", { sessionId: id });
    expect(existsSync(first)).toBe(false);
    await core.stop();
    rmSync(attachmentsRoot, { recursive: true, force: true });
  });

  test("a message typed instead of answering refuses the open prompts, and the message still goes to the agent", async () => {
    const answers: unknown[] = [];
    const { core, notes, agents, ended } = harness(async (events, acp) => {
      const signal = new AbortController().signal;
      const permission = events.requestPermission(
        {
          sessionId: acp,
          toolCall: { toolCallId: "t1", title: "rm -rf build", kind: "execute" },
          options: [
            { optionId: "yes", name: "Yes", kind: "allow_once" },
            { optionId: "never", name: "No, never", kind: "reject_always" },
            { optionId: "skip", name: "No, continue without running it", kind: "reject_once" },
            { optionId: "redirect", name: "No, and tell Codex what to do differently", kind: "reject_once" },
          ],
        },
        signal,
      );
      const form = events.elicit({ mode: "form", sessionId: acp, message: "Which one?", requestedSchema: { type: "object" } } as never, signal);
      answers.push(...(await Promise.all([permission, form])));
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "clean" });
    await Bun.sleep(5);
    expect(await core.call("session.prompts", { sessionId: id })).toHaveLength(2);
    agents[0]!.canSteer = true;
    await core.call("session.send", { sessionId: id, input: "keep build, clean dist" });
    await done;
    expect(answers).toEqual([{ outcome: { outcome: "selected", optionId: "redirect" } }, { action: "decline" }]);
    expect(agents[0]?.steered).toEqual(["acp-1 keep build, clean dist"]);
    expect(await core.call("session.prompts", { sessionId: id })).toEqual([]);
    const settled = notes.filter((n) => (n.params as { part?: { type: string } }).part?.type === "prompt-settled");
    expect(settled).toHaveLength(2);
    await core.stop();
  });

  test("Codex asking to run one of oren's own tools is allowed once without asking the person", async () => {
    let answer: unknown;
    const { core, ended } = harness(async (events, acp) => {
      // Codex announces the MCP call, then asks before running it ("Run a tool").
      update(acp, events, { sessionUpdate: "tool_call", toolCallId: "m1", title: "oren: settings_get", kind: "execute", status: "pending", rawInput: { server: "oren", tool: "settings_get", arguments: {} } });
      answer = await events.requestPermission(
        {
          sessionId: acp,
          toolCall: { toolCallId: "m1", title: "Run a tool", kind: "execute" },
          options: [
            { optionId: "allow_once", name: "Allow", kind: "allow_once" },
            { optionId: "allow_always", name: "Always allow", kind: "allow_always" },
            { optionId: "cancel", name: "Cancel", kind: "reject_once" },
          ],
        },
        new AbortController().signal,
      );
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "what theme am I on?" });
    await done;
    expect(answer).toEqual({ outcome: { outcome: "selected", optionId: "allow_once" } });
    expect(await core.call("session.prompts", { sessionId: id })).toEqual([]);
    await core.stop();
  });

  test("a form elicitation is shown as asked and answered with the form's content", async () => {
    let answer: unknown;
    const schema = {
      type: "object",
      properties: {
        question_0: { type: "string", title: "Placement", oneOf: [{ const: "Inline", title: "Inline" }] },
        question_0_custom: { type: "string", title: "Other" },
      },
    };
    const { core, ended } = harness(async (events, acp) => {
      answer = await events.elicit(
        { mode: "form", sessionId: acp, message: "Where should it go?", requestedSchema: schema } as never,
        new AbortController().signal,
      );
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "ask me" });
    await Bun.sleep(5);
    const [prompt] = (await core.call("session.prompts", { sessionId: id })) as { id: string; kind: string; schema: unknown; message: string }[];
    expect(prompt).toMatchObject({ kind: "form", message: "Where should it go?", schema });
    await core.call("session.respond", { promptId: prompt!.id, action: "accept", content: { question_0: "Inline" } });
    await done;
    expect(answer).toEqual({ action: "accept", content: { question_0: "Inline" } });
    await core.stop();
  });

  test("a stop the agent never answers still ends the turn, its running call marked stopped", async () => {
    let finish: () => void = () => {};
    const { core, ended } = harness(
      async (events, acp) => {
        update(acp, events, { sessionUpdate: "tool_call", toolCallId: "t1", title: "sleep", kind: "execute", status: "in_progress", rawInput: { command: "sleep 30" } });
        // Like an agent that ignores the cancel: the prompt answers only much later.
        await new Promise<void>((resolve) => (finish = resolve));
        return { stopReason: "end_turn" };
      },
      undefined,
      { stopGraceMs: 20 },
    );
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "run it" });
    await Bun.sleep(5);
    await core.call("session.cancel", { sessionId: id });
    await done;
    const { messages } = (await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[] };
    const call = messages.flatMap((message) => message.parts).find((part) => part.type.startsWith("tool-")) as { state: string; errorText?: string };
    expect([call.state, call.errorText]).toEqual(["output-error", "Interrupted"]);

    // The agent's late answer must not end the next turn.
    const next = ended(id);
    finish();
    await Bun.sleep(5);
    expect(((await core.call("session.get", { sessionId: id })) as { running: boolean }).running).toBe(false);
    await core.call("session.send", { sessionId: id, input: "again" });
    await Bun.sleep(5);
    expect(((await core.call("session.get", { sessionId: id })) as { running: boolean }).running).toBe(true);
    finish();
    await next;
    await core.stop();
  });

  test("stopping the turn cancels what it was asking", async () => {
    let answer: unknown;
    const { core, ended } = harness(async (events, acp) => {
      answer = await events.elicit(
        { mode: "form", sessionId: acp, message: "?", requestedSchema: { type: "object", properties: {} } } as never,
        new AbortController().signal,
      );
      return { stopReason: "cancelled" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "ask me" });
    await Bun.sleep(5);
    await core.call("session.cancel", { sessionId: id });
    await done;
    expect(answer).toEqual({ action: "cancel" });
    await core.stop();
  });

  test("an agent that fails ends the turn with loop's error part, not a stuck thread", async () => {
    const { core, notes, ended } = harness(async () => {
      throw new Error("not signed in");
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hi" });
    await done;
    const parts = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { part: { type: string; data?: unknown } }).part);
    expect(parts.at(-2)).toEqual({ type: "error", data: { message: "not signed in" } });
    expect(parts.at(-1)).toEqual({ type: "session-running", data: { running: false } });
    await core.stop();
  });

  test("the picker keeps every model an agent offers after a turn switches model", async () => {
    const { core, ended } = harness(replyScript);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hello", model: "claude-code/haiku" });
    await done;
    const ids = ((await core.call("catalog.list", {})) as { id: string }[]).map((m) => m.id);
    expect(ids).toContain("claude-code/default");
    expect(ids).toContain("claude-code/haiku");
    await core.stop();
  });

  test("a background shell runs past its turn, and the turn the agent starts when it ends is a new reply", async () => {
    let agentEvents: AgentEvents | undefined;
    const claude = (toolName: string, extra: object = {}) => ({ claudeCode: { toolName, ...extra } });
    const { core, notes, ended } = harness(async (events, acp) => {
      agentEvents = events;
      update(acp, events, { sessionUpdate: "tool_call", toolCallId: "bg", title: "Terminal", name: "Bash", kind: "execute", status: "pending", rawInput: {}, _meta: claude("Bash") });
      update(acp, events, { sessionUpdate: "tool_call_update", toolCallId: "bg", rawInput: { command: "sleep 5", run_in_background: true }, _meta: claude("Bash") });
      update(acp, events, { sessionUpdate: "tool_call_update", toolCallId: "bg", _meta: claude("Bash", { toolResponse: { backgroundTaskId: "t1", backgroundOutputPath: "/nope/t1.output" } }) });
      update(acp, events, { sessionUpdate: "tool_call_update", toolCallId: "bg", status: "completed", _meta: claude("Bash") });
      update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "started" } });
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const first = ended(id);
    await core.call("session.send", { sessionId: id, input: "run it" });
    await first;
    expect(await core.call("session.shells", { sessionId: id })).toMatchObject([{ id: "bg", command: "sleep 5", running: true }]);

    // Minutes later: the command ends, and Claude starts a turn of its own.
    const second = ended(id);
    update("acp-1", agentEvents!, { sessionUpdate: "tool_call_update", toolCallId: "bg", _meta: { terminal_exit: { terminal_id: "bg", exit_code: 0 } } });
    update("acp-1", agentEvents!, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "It finished." } });
    update("acp-1", agentEvents!, { sessionUpdate: "usage_update", used: 1, size: 2, cost: { amount: 0.01, currency: "USD" } });
    await second;

    expect(await core.call("session.shells", { sessionId: id })).toMatchObject([{ id: "bg", running: false, exitCode: 0 }]);
    const view = (await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[]; running: boolean };
    expect(view.running).toBe(false);
    expect(view.messages.map((m) => m.role)).toEqual(["user", "assistant", "assistant"]);
    expect(view.messages[2]?.parts).toMatchObject([{ type: "text", text: "It finished." }]);
    const shellEvents = notes.filter((n) => (n.params as { part?: { type: string } }).part?.type === "shells");
    expect(shellEvents).toHaveLength(2);
    await core.stop();
  });

  test("a context reading that arrives between turns still moves the ring, and is kept", async () => {
    let agentEvents: AgentEvents | undefined;
    const { core, notes, ended } = harness(async (events, acp) => {
      agentEvents = events;
      update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "done" } });
      update(acp, events, { sessionUpdate: "usage_update", used: 150_000, size: 200_000 });
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hello" });
    await done;

    // Claude compacts on its own while idle, and reports the smaller context
    // after the turn ended; an agent may also report usage after its answer.
    update("acp-1", agentEvents!, { sessionUpdate: "usage_update", used: 20_000, size: 200_000 });

    const readings = notes
      .map((n) => (n.params as { part?: { type: string; data?: { used?: number } } }).part)
      .filter((part) => part?.type === "context-usage")
      .map((part) => part?.data?.used);
    expect(readings).toEqual([150_000, 20_000]);
    const view = (await core.call("session.messages", { sessionId: id })) as { context?: { used: number }; running: boolean };
    expect(view.context?.used).toBe(20_000);
    expect(view.running).toBe(false);
    await core.stop();
  });

  test("a mode picked in the composer is set on the agent before the prompt", async () => {
    const { core, agents, ended } = harness(replyScript);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "plan it", agent: "mode:plan" });
    await done;
    expect(agents[0]?.calls).toEqual(["newSession", "set mode=plan", "prompt acp-1"]);
    const catalog = (await core.call("catalog.list", {})) as { modes?: { id: string }[]; currentMode?: string }[];
    expect(catalog[0]?.modes?.map((m) => m.id)).toEqual(["mode:default", "mode:plan", "mode:auto"]);
    await core.stop();
  });

  test("compacting runs the agent's /compact as its own turn and answers with the summary", async () => {
    const { core, notes, ended } = harness(async (events, acp, prompt) => {
      if (prompt === "/compact") {
        update(acp, events, { sessionUpdate: "compaction_update", compactionId: "c1", status: "in_progress" });
        update(acp, events, { sessionUpdate: "compaction_update", compactionId: "c1", status: "completed", summary: [{ type: "text", text: "We fixed the build." }] });
      }
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hello" });
    await done;
    const result = (await core.call("session.compact", { sessionId: id })) as { summary: string };
    expect(result.summary).toBe("We fixed the build.");
    const parts = notes.map((n) => (n.params as { part?: { type: string; data?: unknown } }).part).filter(Boolean);
    expect(parts.filter((p) => p!.type === "user-message")).toHaveLength(1);
    expect(parts).toContainEqual({ type: "compact-start", data: { reason: "manual" } });
    await core.stop();
  });

  test("a /compact typed in the composer draws as manual compaction", async () => {
    const { core, notes, ended } = harness(async (events, acp, prompt) => {
      if (prompt === "/compact") {
        update(acp, events, { sessionUpdate: "compaction_update", compactionId: "c1", status: "in_progress" });
      }
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "/compact" });
    await done;
    const parts = notes.map((n) => (n.params as { part?: { type: string; data?: unknown } }).part).filter(Boolean);
    expect(parts).toContainEqual({ type: "compact-start", data: { reason: "manual" } });
    await core.stop();
  });

  test("compaction settings reach Claude when it opens a session", async () => {
    const { core, agents, ended } = harness(replyScript);
    const settings = (await core.call("settings.list", {})) as { key: string; value: boolean }[];
    expect(settings.map((s) => [s.key, s.value])).toEqual([
      ["claude.autoCompact", true],
      ["claude.idleCompaction", true],
      ["codex.autoCompact", true],
    ]);
    await core.call("settings.set", { key: "claude.autoCompact", value: false });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hi" });
    await done;
    expect(agents.at(-1)?.metas[0]).toEqual({
      claudeCode: { options: { allowedTools: ["mcp__oren"], settings: { autoCompactEnabled: false, idleCompaction: true } } },
    });
    await core.stop();
  });

  test("an unknown method answers in loop's words", async () => {
    const { core } = harness(replyScript);
    await expect(core.call("session.tree", {})).rejects.toThrow("Method not found: session.tree");
    await core.stop();
  });
});
