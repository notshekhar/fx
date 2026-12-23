/**
 * Phase 2 at the core's seam: MCP servers reaching agents, subthreads that
 * report to their parent, branches from any message, pins, artifacts and the
 * settings tool — loop RPC and oren's MCP tools in, a faked agent underneath.
 */
import { describe, expect, test } from "bun:test";
import type { ContentBlock } from "@agentclientprotocol/sdk";

import type { TranscriptMessage } from "@oren/transcript";

import { DeviceService } from "../devices/service.js";
import type { OrenTool } from "../mcp/protocol.js";
import { OREN_SERVER_NAME } from "../mcp/host.js";
import { OREN_INSTRUCTIONS } from "../mcp/instructions.js";
import { harness, newThread, replyScript, update } from "./testing.js";
import type { OrenCore } from "./index.js";

const textOf = (blocks: readonly ContentBlock[]) => blocks.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
const orenServerFor = (sessionId: string) => ({ name: OREN_SERVER_NAME, command: "oren", args: [], env: [{ name: "OREN_MCP_TOKEN", value: sessionId }] });

function tool(core: OrenCore, name: string): OrenTool {
  const found = core.mcpTools.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`no tool ${name}`);
  return found;
}

async function runTool(core: OrenCore, name: string, sessionId: string, args: Record<string, unknown> = {}) {
  return tool(core, name).run(args, { sessionId });
}

async function messages(core: OrenCore, sessionId: string): Promise<TranscriptMessage[]> {
  return ((await core.call("session.messages", { sessionId })) as { messages: TranscriptMessage[] }).messages;
}

async function talk(core: OrenCore, ended: (id: string) => Promise<void>, sessionId: string, input: string): Promise<void> {
  const done = ended(sessionId);
  await core.call("session.send", { sessionId, input });
  await done;
}

describe("MCP servers", () => {
  test("a session opens with the person's enabled servers the agent can run, then oren's own", async () => {
    const { core, agents, ended } = harness(replyScript, undefined, { orenServerFor });
    await core.call("mcp.add", { name: "files", transport: "stdio", command: "files-mcp", args: ["--root", "/"], env: [{ name: "TOKEN", value: "s3cret" }] });
    await core.call("mcp.add", { name: "remote", transport: "http", url: "https://example.com/mcp", headers: [] });
    await core.call("mcp.add", { name: "off", transport: "stdio", command: "off-mcp", enabled: false });
    const id = await newThread(core);
    await talk(core, ended, id, "hi");
    // The fake agent says nothing about http, so it gets stdio servers only.
    expect(agents[0]!.mcpServers[0]).toEqual([
      { name: "files", command: "files-mcp", args: ["--root", "/"], env: [{ name: "TOKEN", value: "s3cret" }] },
      orenServerFor(id),
    ]);
    await core.stop();
  });

  test("Settings sees oren's own server with every tool it gives agents", async () => {
    const { core } = harness(replyScript);
    const builtin = (await core.call("mcp.builtin", {})) as { name: string; tools: { name: string }[] };
    expect(builtin.name).toBe("oren");
    expect(builtin.tools.map((tool) => tool.name)).toEqual(core.mcpTools.map((tool) => tool.name));
    expect(builtin.tools.map((tool) => tool.name)).toContain("thread_start");
    await core.stop();
  });

  test("oren's own server is on by default, and switched off a new thread opens without it", async () => {
    const { core, agents, ended } = harness(replyScript, undefined, { orenServerFor });
    expect(((await core.call("mcp.builtin", {})) as { enabled: boolean }).enabled).toBe(true);
    await core.call("mcp.setBuiltinEnabled", { enabled: false });
    expect(((await core.call("mcp.builtin", {})) as { enabled: boolean }).enabled).toBe(false);
    await talk(core, ended, await newThread(core), "hi");
    expect(agents[0]!.mcpServers[0]).toEqual([]);

    await core.call("mcp.setBuiltinEnabled", { enabled: true });
    const id = await newThread(core);
    await talk(core, ended, id, "hi");
    expect(agents.at(-1)!.mcpServers.at(-1)).toEqual([orenServerFor(id)]);
    await core.stop();
  });

  test("an agent that takes a system prompt is told about oren's tools there, and not in its prompt", async () => {
    const { core, agents, ended } = harness(replyScript, undefined, { orenServerFor });
    await talk(core, ended, await newThread(core), "hi");
    expect(agents[0]!.instructions).toEqual([OREN_INSTRUCTIONS]);
    expect(textOf(agents[0]!.lastPrompt)).toBe("hi");
    await core.stop();
  });

  test("an agent that takes no system prompt hears oren's instructions ahead of its first prompt only", async () => {
    const { core, agents, ended } = harness(replyScript, undefined, {
      orenServerFor,
      configure: (agent) => (agent.takesSystemPrompt = false),
    });
    const id = await newThread(core);
    await talk(core, ended, id, "hi");
    expect(textOf(agents[0]!.lastPrompt)).toBe(`${OREN_INSTRUCTIONS}hi`);
    await talk(core, ended, id, "again");
    expect(textOf(agents[0]!.lastPrompt)).toBe("again");
    await core.stop();
  });

  test("an agent that takes no system prompt hears oren's instructions once on a session it resumes", async () => {
    const noSystemPrompt = { orenServerFor, configure: (agent: { takesSystemPrompt: boolean }) => (agent.takesSystemPrompt = false) };
    const first = harness(replyScript, undefined, noSystemPrompt);
    const id = await newThread(first.core);
    await talk(first.core, first.ended, id, "hi");
    await first.core.stop();

    // oren restarted: the agent re-opens the session it had, which this run never briefed.
    const second = harness(replyScript, first.path, noSystemPrompt);
    await talk(second.core, second.ended, id, "back");
    expect(second.agents[0]!.calls[0]).toStartWith("reopen");
    expect(textOf(second.agents[0]!.lastPrompt)).toBe(`${OREN_INSTRUCTIONS}back`);
    await talk(second.core, second.ended, id, "again");
    expect(textOf(second.agents[0]!.lastPrompt)).toBe("again");
    await second.core.stop();
  });

  test("with oren's server off, the agent hears nothing about its tools", async () => {
    const { core, agents, ended } = harness(replyScript, undefined, { orenServerFor });
    await core.call("mcp.setBuiltinEnabled", { enabled: false });
    await talk(core, ended, await newThread(core), "hi");
    expect(agents[0]!.instructions).toEqual([undefined]);
    await core.stop();
  });

  test("the instructions name every oren tool, and no tool that doesn't exist", () => {
    // With devices, as the app runs: the device tools exist only then.
    const { core } = harness(replyScript, undefined, { devices: new DeviceService([]) });
    // `mcp__oren__…` is the example of a harness prefix, not a tool of its own.
    const named = new Set([...OREN_INSTRUCTIONS.matchAll(/`([a-z]+_[a-z_]+|sql)`/g)].map((match) => match[1]).filter((name) => !name?.startsWith("mcp__")));
    expect([...named].sort()).toEqual(core.mcpTools.map((tool) => tool.name).sort());
  });

  test("the list hides secret values, and an edit that leaves one blank keeps it", async () => {
    const { core, agents, ended } = harness(replyScript);
    const added = (await core.call("mcp.add", { name: "files", transport: "stdio", command: "a", env: [{ name: "TOKEN", value: "s3cret" }] })) as { id: string };
    expect(((await core.call("mcp.list", {})) as { env: unknown }[])[0]!.env).toEqual([{ name: "TOKEN", value: "" }]);
    await core.call("mcp.update", { id: added.id, name: "files", transport: "stdio", command: "b", env: [{ name: "TOKEN", value: "" }] });
    await talk(core, ended, await newThread(core), "hi");
    expect(agents[0]!.mcpServers[0]).toEqual([{ name: "files", command: "b", args: [], env: [{ name: "TOKEN", value: "s3cret" }] }]);
    await expect(core.call("mcp.add", { name: "oren", transport: "stdio", command: "x" })).rejects.toThrow("oren's own server");
    await core.stop();
  });
});

describe("subthreads", () => {
  test("thread_start runs a child under its parent, and the parent hears its reply as a card", async () => {
    const { core, agents, ended } = harness(replyScript);
    const parent = await newThread(core);
    await talk(core, ended, parent, "plan the work");
    const parentHears = ended(parent);
    const started = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "write the tests", title: "Tests" })).text) as { threadId: string };
    await parentHears;

    const rows = (await core.call("session.list", {})) as { id: string; parentId?: string; threadKind?: string; name?: string }[];
    expect(rows.find((row) => row.id === started.threadId)).toMatchObject({ parentId: parent, threadKind: "subthread", name: "Tests" });

    const child = await messages(core, started.threadId);
    expect(child[0]!.parts[0]).toMatchObject({ type: "data-team", data: { kind: "spawn", title: "Tests", from: { id: parent } } });

    const report = (await messages(core, parent)).at(-2)!;
    expect(report.role).toBe("user");
    expect(report.parts[0]).toMatchObject({ type: "data-team", data: { kind: "mail", mail: [{ kind: "report", text: "Hi there.", from: { id: started.threadId, title: "Tests" } }] } });
    expect(agents[0]!.lastPrompt).toEqual([{ type: "text", text: expect.stringContaining("Its reply:\n\nHi there.") }]);
    await core.stop();
  });

  test("a turn you run in a subthread yourself doesn't report to the parent", async () => {
    const { core, ended } = harness(replyScript);
    const parent = await newThread(core);
    const parentHears = ended(parent);
    const { threadId } = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "go" })).text) as { threadId: string };
    await parentHears;
    const before = (await messages(core, parent)).length;
    await talk(core, ended, threadId, "a question of my own");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await messages(core, parent)).length).toBe(before);
    await core.stop();
  });

  test("a thread messages any other thread, which shows it as the sender's mail and reports back to the sender", async () => {
    const { core, agents, ended } = harness(replyScript);
    const sender = await newThread(core);
    const other = await newThread(core);
    await talk(core, ended, other, "a thread of its own");
    const otherRuns = ended(other);
    const senderHears = ended(sender);
    await runTool(core, "thread_send", sender, { thread_id: other, message: "what did you find?" });
    await otherRuns;
    await senderHears;

    const mail = (await messages(core, other)).at(-2)!;
    expect(mail.parts[0]).toMatchObject({ type: "data-team", data: { kind: "mail", mail: [{ kind: "message", text: "what did you find?", from: { id: sender } }] } });
    const report = (await messages(core, sender)).at(-2)!;
    expect(report.parts[0]).toMatchObject({ type: "data-team", data: { kind: "mail", mail: [{ kind: "report", text: "Hi there.", from: { id: other } }] } });
    expect(agents[0]!.lastPrompt).toEqual([{ type: "text", text: expect.stringContaining(`Thread "Greeting" (thread_id ${other}) finished its turn`) }]);
    await core.stop();
  });

  test("a thread can't message itself, or stop a thread it never sent work to", async () => {
    const { core, ended } = harness(replyScript);
    const caller = await newThread(core);
    const stranger = await newThread(core);
    await talk(core, ended, stranger, "busy with my own work");
    await expect(Promise.resolve(runTool(core, "thread_send", caller, { thread_id: caller, message: "hi" }))).rejects.toThrow("your own thread");
    await expect(runTool(core, "thread_stop", caller, { thread_id: stranger })).rejects.toThrow("you can only stop a thread you started or sent work to");
    await core.stop();
  });

  test("thread_read reads any thread, your own by default, with its last messages when asked", async () => {
    const { core, ended } = harness(replyScript);
    const caller = await newThread(core);
    const other = await newThread(core);
    await talk(core, ended, caller, "my question");
    await talk(core, ended, other, "their question");

    const own = JSON.parse((await runTool(core, "thread_read", caller, { last: 2 })).text) as { threadId: string; lastReply: string; conversation: string };
    expect(own).toMatchObject({ threadId: caller, lastReply: "Hi there.", conversation: "User: my question\n\nAssistant: Hi there." });
    const theirs = JSON.parse((await runTool(core, "thread_read", caller, { thread_id: other, last: 1 })).text) as { conversation: string };
    expect(theirs.conversation).toBe("Assistant: Hi there.");
    expect(JSON.parse((await runTool(core, "thread_read", caller, { thread_id: other })).text)).not.toHaveProperty("conversation");
    await core.stop();
  });
});

describe("branches", () => {
  test("branching at a reply copies the thread up to it, and the first prompt carries it", async () => {
    const { core, agents, ended } = harness(replyScript);
    const id = await newThread(core);
    await talk(core, ended, id, "first question");
    await talk(core, ended, id, "second question");
    const [firstPrompt, firstReply] = await messages(core, id);

    const fork = (await core.call("session.fork", { sessionId: id, entryId: firstReply!.id, position: "at" })) as { sessionId: string };
    expect((await messages(core, fork.sessionId)).map((message) => message.id)).toEqual([firstPrompt!.id, firstReply!.id]);

    const branches = (await core.call("session.branches", { sessionId: id })) as { forks: { sessionId: string; promptId: string }[] };
    expect(branches.forks).toEqual([expect.objectContaining({ sessionId: fork.sessionId, promptId: firstPrompt!.id })]);
    expect(((await core.call("session.branches", { sessionId: fork.sessionId })) as { forkedFrom: { sessionId: string } }).forkedFrom.sessionId).toBe(id);

    await talk(core, ended, fork.sessionId, "a different second question");
    const sent = agents[0]!.lastPrompt;
    expect(sent[0]).toEqual({ type: "text", text: expect.stringContaining("User: first question\n\nAssistant: Hi there.") });
    expect(sent.at(-1)).toEqual({ type: "text", text: "a different second question" });

    // Only the first prompt carries it.
    await talk(core, ended, fork.sessionId, "and another");
    expect(agents[0]!.lastPrompt).toEqual([{ type: "text", text: "and another" }]);
    await core.stop();
  });

  test("branching before a prompt leaves it out and hands its text back", async () => {
    const { core, ended } = harness(replyScript);
    const id = await newThread(core);
    await talk(core, ended, id, "first question");
    await talk(core, ended, id, "second question");
    const secondPrompt = (await messages(core, id))[2]!;
    const fork = (await core.call("session.fork", { sessionId: id, entryId: secondPrompt.id, position: "before" })) as { sessionId: string; text: string };
    expect(fork.text).toBe("second question");
    expect(await messages(core, fork.sessionId)).toHaveLength(2);
    await core.stop();
  });
});

describe("pins, artifacts and settings", () => {
  test("a pinned thread says when it was pinned, until it is unpinned", async () => {
    const { core } = harness(replyScript);
    const id = await newThread(core);
    await core.call("session.pin", { sessionId: id, pinned: true });
    expect(((await core.call("session.get", { sessionId: id })) as { pinnedAt?: number }).pinnedAt).toBeNumber();
    await core.call("session.pin", { sessionId: id, pinned: false });
    expect(((await core.call("session.get", { sessionId: id })) as { pinnedAt?: number }).pinnedAt).toBeUndefined();
    await core.stop();
  });

  test("a page of threads also brings the pinned ones and each thread's parent", async () => {
    const { core, ended } = harness(replyScript);
    const pinned = await newThread(core);
    await core.call("session.pin", { sessionId: pinned, pinned: true });
    const parent = await newThread(core);
    const parentHears = ended(parent);
    const { threadId } = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "go" })).text) as { threadId: string };
    await parentHears;
    await talk(core, ended, threadId, "newest activity");
    const page = ((await core.call("session.list", { limit: 1 })) as { id: string }[]).map((row) => row.id);
    expect(page).toEqual(expect.arrayContaining([threadId, parent, pinned]));
    await core.stop();
  });

  test("an artifact belongs to its folder: every thread there shares it, other folders can't touch it", async () => {
    const { core, notes } = harness(replyScript);
    const threadIn = async (cwd: string) =>
      ((await core.call("session.create", { provider: "claude-code", model: "claude-code/default", cwd })) as { sessionId: string }).sessionId;
    const maker = await threadIn("/work/app");
    const sibling = await threadIn("/work/app");
    const stranger = await threadIn("/work/other");
    const made = JSON.parse((await runTool(core, "artifact_create", maker, { title: "Page", kind: "html", content: "<p>1</p>" })).text) as { id: string; cwd: string };
    expect(made.cwd).toBe("/work/app");

    await runTool(core, "artifact_update", sibling, { id: made.id, content: "<p>2</p>" });
    expect((await runTool(core, "artifact_read", sibling, { id: made.id })).text).toBe("<p>2</p>");
    expect(await core.call("artifact.list", { cwd: "/work/app" })).toEqual([expect.objectContaining({ id: made.id, content: "<p>2</p>", version: 2 })]);
    expect(notes.filter((note) => note.method === "artifact.changed")).toHaveLength(2);

    await expect(Promise.resolve(runTool(core, "artifact_update", stranger, { id: made.id, content: "x" }))).rejects.toThrow("no artifact");
    await expect(Promise.resolve(runTool(core, "artifact_read", stranger, { id: made.id }))).rejects.toThrow("no artifact");
    expect(await core.call("artifact.list", { cwd: "/work/other" })).toEqual([]);
    await core.stop();
  });

  test("the settings tool lists oren's and the window's settings, and changes a window one through the window", async () => {
    const { core, notes } = harness(replyScript);
    await core.call("clientSettings.sync", {
      settings: [
        { key: "theme", type: "enum", options: ["light", "dark", "system"], description: "Colour theme", value: "system" },
        { key: "glassOpacity", type: "number", min: 40, max: 100, description: "Glass opacity", value: 80 },
      ],
    });
    const listed = JSON.parse((await runTool(core, "settings_get", "any")).text) as { key: string; scope: string }[];
    expect(listed.map((setting) => [setting.key, setting.scope])).toContainEqual(["theme", "window"]);
    expect(listed.map((setting) => [setting.key, setting.scope])).toContainEqual(["claude.autoCompact", "oren"]);

    await runTool(core, "settings_set", "any", { key: "theme", value: "dark" });
    expect(notes).toContainEqual({ method: "clientSettings.apply", params: { key: "theme", value: "dark" } });
    await expect(runTool(core, "settings_set", "any", { key: "theme", value: "purple" })).rejects.toThrow("one of light, dark, system");
    await expect(runTool(core, "settings_set", "any", { key: "nope", value: 1 })).rejects.toThrow("Unknown setting");
    await expect(runTool(core, "settings_set", "any", { key: "glassOpacity", value: 10 })).rejects.toThrow("from 40 to 100");

    await runTool(core, "settings_set", "any", { key: "claude.autoCompact", value: false });
    expect(await core.call("settings.list", {})).toContainEqual(expect.objectContaining({ key: "claude.autoCompact", value: false }));
    await core.stop();
  });
});

describe("listing artifacts and threads", () => {
  const threadIn = async (core: OrenCore, cwd: string) =>
    ((await core.call("session.create", { provider: "claude-code", model: "claude-code/default", cwd })) as { sessionId: string }).sessionId;
  const listed = async <T>(core: OrenCore, name: string, sessionId: string, args: Record<string, unknown> = {}) =>
    JSON.parse((await runTool(core, name, sessionId, args)).text) as T;
  type ArtifactPage = { artifacts: { title: string; matches?: { line: number; text: string }[] }[]; total: number; next_cursor: string | null };

  test("artifact_list lists the caller's folder unless told otherwise, and filters by search, grep and date", async () => {
    const { core } = harness(replyScript);
    const here = await threadIn(core, "/work/app");
    const sibling = await threadIn(core, "/work/app");
    const elsewhere = await threadIn(core, "/work/other");
    await runTool(core, "artifact_create", here, { title: "Hello page", kind: "html", content: "<h1>Hello</h1>\n<p>launch notes</p>" });
    await runTool(core, "artifact_create", sibling, { title: "Pricing table", kind: "markdown", content: "| plan | price |\n| pro | 20 |" });
    await runTool(core, "artifact_create", elsewhere, { title: "Other", kind: "code", content: "launch()" });

    // Your folder by default, whichever thread made them; this_thread narrows it, cwd points elsewhere.
    expect((await listed<ArtifactPage>(core, "artifact_list", here)).artifacts.map((a) => a.title).sort()).toEqual(["Hello page", "Pricing table"]);
    expect((await listed<ArtifactPage>(core, "artifact_list", here, { this_thread: true })).artifacts.map((a) => a.title)).toEqual(["Hello page"]);
    expect((await listed<ArtifactPage>(core, "artifact_list", here, { cwd: "/work/other" })).artifacts.map((a) => a.title)).toEqual(["Other"]);

    // Fuzzy: an abbreviated title word, or a word only in the body.
    expect((await listed<ArtifactPage>(core, "artifact_list", here, { cwd: "/work/app", search: "prcng" })).artifacts.map((a) => a.title)).toEqual(["Pricing table"]);
    expect((await listed<ArtifactPage>(core, "artifact_list", here, { cwd: "/work/app", search: "launch" })).artifacts.map((a) => a.title)).toEqual(["Hello page"]);

    const grep = await listed<ArtifactPage>(core, "artifact_list", here, { cwd: "/work/app", grep: "pro \\|" });
    expect(grep.artifacts).toEqual([expect.objectContaining({ title: "Pricing table", matches: [{ line: 2, text: "| pro | 20 |" }] })]);

    expect((await listed<ArtifactPage>(core, "artifact_list", here, { cwd: "/work/app", updated_after: "2999-01-01" })).total).toBe(0);
    expect((await listed<ArtifactPage>(core, "artifact_list", here, { cwd: "/work/app", updated_before: "2999-01-01" })).total).toBe(2);
    await expect(runTool(core, "artifact_list", here, { updated_after: "last tuesday" })).rejects.toThrow("ISO 8601");
    await core.stop();
  });

  test("a list comes a page at a time, and next_cursor reaches the rest", async () => {
    const { core } = harness(replyScript);
    const id = await threadIn(core, "/work/app");
    for (const n of [1, 2, 3, 4, 5]) await runTool(core, "artifact_create", id, { title: `Note ${n}`, kind: "markdown", content: `${n}` });
    const first = await listed<ArtifactPage>(core, "artifact_list", id, { limit: 2 });
    expect(first.artifacts).toHaveLength(2);
    expect(first.total).toBe(5);
    const seen = [...first.artifacts.map((a) => a.title)];
    for (let cursor = first.next_cursor; cursor !== null; ) {
      const page = await listed<ArtifactPage>(core, "artifact_list", id, { limit: 2, cursor });
      seen.push(...page.artifacts.map((a) => a.title));
      cursor = page.next_cursor;
    }
    expect(seen.sort()).toEqual(["Note 1", "Note 2", "Note 3", "Note 4", "Note 5"]);
    await core.stop();
  });

  test("thread_list shows your folder's threads by default, your subthreads with their reply when asked, or another folder's", async () => {
    const { core, ended } = harness(replyScript);
    const parent = await threadIn(core, "/work/app");
    const parentHears = ended(parent);
    const { threadId } = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "go", title: "Tests" })).text) as { threadId: string };
    await parentHears;
    const loner = await threadIn(core, "/work/app");
    await talk(core, ended, loner, "tune the database indexes");

    type ThreadPage = { threads: { threadId: string; kind: string; lastReply?: string; matches?: unknown[] }[]; total: number };
    const stranger = await threadIn(core, "/work/other");

    const folder = await listed<ThreadPage>(core, "thread_list", parent);
    expect(folder.threads.map((t) => t.threadId).sort()).toEqual([parent, threadId, loner].sort());

    const own = await listed<ThreadPage>(core, "thread_list", parent, { subthreads: true });
    expect(own.threads).toEqual([expect.objectContaining({ threadId, kind: "subthread", lastReply: "Hi there." })]);

    const elsewhere = await listed<ThreadPage>(core, "thread_list", parent, { cwd: "/work/other" });
    expect(elsewhere.threads.map((t) => t.threadId)).toEqual([stranger]);

    const searched = await listed<ThreadPage>(core, "thread_list", parent, { cwd: "/work/app", search: "indexes" });
    expect(searched.threads.map((t) => t.threadId)).toEqual([loner]);
    const grepped = await listed<ThreadPage>(core, "thread_list", parent, { cwd: "/work/app", grep: "database" });
    expect(grepped.threads).toEqual([expect.objectContaining({ threadId: loner, kind: "thread", matches: [expect.objectContaining({ text: expect.stringContaining("database") })] })]);
    await core.stop();
  });
});

describe("a subthread messaging its parent", () => {
  test("arrives in the parent as the child's mail and runs as the parent's next turn", async () => {
    const { core, agents, ended } = harness(replyScript);
    const parent = await newThread(core);
    const reported = ended(parent);
    const { threadId } = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "go", title: "Scout" })).text) as { threadId: string };
    await reported;

    const heard = ended(parent);
    const answer = JSON.parse((await runTool(core, "thread_message_parent", threadId, { message: "Which branch should I use?" })).text) as { threadId: string };
    await heard;
    expect(answer.threadId).toBe(parent);
    const mail = (await messages(core, parent)).at(-2)!;
    expect(mail.parts[0]).toMatchObject({
      type: "data-team",
      data: { kind: "mail", mail: [{ kind: "message", text: "Which branch should I use?", from: { id: threadId, title: "Scout" } }] },
    });
    expect(agents[0]!.lastPrompt).toEqual([{ type: "text", text: expect.stringContaining(`(thread_id ${threadId}) sent you a message`) }]);
    await core.stop();
  });

  test("a thread nobody started has no parent to message", async () => {
    const { core } = harness(replyScript);
    const loner = await newThread(core);
    await expect(Promise.resolve(runTool(core, "thread_message_parent", loner, { message: "hi" }))).rejects.toThrow(
      "only a subthread can message",
    );
    await core.stop();
  });
});

describe("picking what a subthread runs on", () => {
  test("thread_agents lists every enabled agent with its models, efforts and modes, and what you run on", async () => {
    const { core, ended } = harness(replyScript);
    const parent = await newThread(core);
    await talk(core, ended, parent, "hello");

    const offered = JSON.parse((await runTool(core, "thread_agents", parent)).text) as {
      agents: { id: string; known: boolean; models: { id: string }[]; modes: { id: string }[] }[];
      yours: { agent: string; model: string };
    };
    expect(offered.yours).toMatchObject({ agent: "claude-code", model: "claude-code/default" });
    const claude = offered.agents.find((agent) => agent.id === "claude-code")!;
    expect(claude.known).toBe(true);
    expect(claude.models.map((model) => model.id)).toEqual(["default", "haiku"]);
    expect(claude.modes.map((mode) => mode.id)).toEqual(["default", "plan", "auto"]);
    // Never opened a session: listed, with nothing to check a pick against.
    expect(offered.agents.find((agent) => agent.id === "codex-cli")).toMatchObject({ known: false, models: [] });
    await core.stop();
  });

  test("a subthread runs any model of the parent's agent at the effort and mode asked, and keeps that pick", async () => {
    const { core, agents, ended } = harness(replyScript);
    const parent = await newThread(core);
    await talk(core, ended, parent, "hello");

    const heard = ended(parent);
    const view = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "go", model: "haiku", effort: "high", mode: "plan" })).text) as {
      threadId: string;
    };
    await heard;
    expect(view).toMatchObject({ agent: "claude-code/haiku", effort: "high" });
    expect(agents.at(-1)!.calls).toEqual(expect.arrayContaining(["set model=haiku", "set mode=plan"]));
    const row = (await core.call("session.get", { sessionId: view.threadId })) as { choices?: unknown };
    expect(row.choices).toEqual({
      model: "claude-code/haiku",
      options: [{ id: "reasoningEffort", value: "high" }, { id: "agent", value: "mode:plan" }],
    });
    await core.stop();
  });

  test("a subthread runs on another agent, at that agent's default unless a model is asked", async () => {
    const { core, ended } = harness(replyScript);
    const parent = await newThread(core);
    await talk(core, ended, parent, "hello");

    let heard = ended(parent);
    const byAgent = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "go", agent: "codex-cli" })).text) as { agent: string };
    await heard;
    expect(byAgent.agent).toBe("codex-cli/default");

    heard = ended(parent);
    const byModel = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "go", model: "codex-cli/haiku" })).text) as { agent: string };
    await heard;
    expect(byModel.agent).toBe("codex-cli/haiku");
    await core.stop();
  });

  test("an agent oren doesn't have, or a model, effort or mode it doesn't offer, is refused with what there is", async () => {
    const { core, ended } = harness(replyScript);
    const parent = await newThread(core);
    await talk(core, ended, parent, "hello");
    const start = (args: Record<string, unknown>) => Promise.resolve(runTool(core, "thread_start", parent, { prompt: "go", ...args }));
    await expect(start({ agent: "nope" })).rejects.toThrow('no enabled agent "nope"');
    await expect(start({ model: "opus" })).rejects.toThrow('no model "opus"; it offers: default, haiku');
    await expect(start({ mode: "yolo" })).rejects.toThrow('no mode "yolo"; it offers: default, plan, auto');
    await expect(start({ agent: "codex-cli", model: "claude-code/haiku" })).rejects.toThrow("belongs to claude-code, not codex-cli");
    await core.stop();
  });
});

describe("archiving threads", () => {
  test("an agent archives another idle thread and brings it back, but not its own or one mid-turn", async () => {
    let finish: () => void = () => {};
    const { core, ended } = harness(async (events, acp, prompt) => {
      if (prompt === "wait") await new Promise<void>((resolve) => (finish = resolve));
      return replyScript(events, acp, prompt);
    });
    const caller = await newThread(core);
    const other = await newThread(core);
    await talk(core, ended, other, "hello");

    await runTool(core, "thread_archive", caller, { thread_id: other });
    expect(((await core.call("session.get", { sessionId: other })) as { archivedAt?: number }).archivedAt).toBeNumber();
    await runTool(core, "thread_archive", caller, { thread_id: other, archived: false });
    expect(((await core.call("session.get", { sessionId: other })) as { archivedAt?: number }).archivedAt).toBeUndefined();

    await expect(Promise.resolve(runTool(core, "thread_archive", caller, { thread_id: caller }))).rejects.toThrow("can't archive itself");
    const done = ended(other);
    await core.call("session.send", { sessionId: other, input: "wait" });
    await Bun.sleep(5);
    await expect(Promise.resolve(runTool(core, "thread_archive", caller, { thread_id: other }))).rejects.toThrow("mid-turn");
    finish();
    await done;
    await core.stop();
  });
});

describe("a subthread's word reaching a parent mid-turn", () => {
  test("is steered in and still draws as the subthread's card, not its prompt text", async () => {
    let next: () => void = () => {};
    const { core, agents, ended } = harness(async (events, acp) => {
      update(acp, events, { sessionUpdate: "agent_message_chunk", messageId: `${acp}-a`, content: { type: "text", text: "Working" } });
      // Only the parent's session (the first one opened) waits for its next step.
      if (acp === "acp-1") await new Promise<void>((resolve) => (next = resolve));
      update(acp, events, { sessionUpdate: "agent_message_chunk", messageId: `${acp}-b`, content: { type: "text", text: "Done." } });
      return { stopReason: "end_turn" };
    });
    const parent = await newThread(core);
    const parentDone = ended(parent);
    await core.call("session.send", { sessionId: parent, input: "start the work" });
    await Bun.sleep(5);
    agents[0]!.canSteer = true;
    const { threadId } = JSON.parse((await runTool(core, "thread_start", parent, { prompt: "go", title: "Scout" })).text) as { threadId: string };
    await Bun.sleep(30);
    expect(agents[0]!.steered.some((text) => text.includes(`(thread_id ${threadId}) finished its turn`))).toBe(true);

    next();
    await parentDone;
    const report = (await messages(core, parent)).find((message) => message.role === "user" && message.parts[0]?.type === "data-team");
    expect(report?.parts).toEqual([
      expect.objectContaining({ type: "data-team", data: expect.objectContaining({ kind: "mail", mail: [expect.objectContaining({ kind: "report" })] }) }),
    ]);
    await core.stop();
  });
});
