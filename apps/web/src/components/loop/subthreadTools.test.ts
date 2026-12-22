import { describe, expect, it } from "vitest";

import { formatToolArgs } from "./loopToolSummary";
import { kindIdOf } from "./loopVerbGroup";
import { isSubthreadTool, listedSubthreadsOf, modelLabel, startedSubthreadOf, SUBTHREAD_START_TOOL } from "./subthreadTools";

const VIEW = { threadId: "7f3c2a10-0000-4000-8000-000000000000", title: "Write the endpoint", status: "running", agent: "claude-code/opus", lastReply: "" };

describe("reading a thread_start call", () => {
  it("finds the subthread in the tool's JSON answer", () => {
    expect(startedSubthreadOf(JSON.stringify(VIEW, null, 2))).toEqual({
      threadId: VIEW.threadId,
      title: VIEW.title,
      agent: VIEW.agent,
    });
  });

  it("finds it inside an MCP content list too", () => {
    const output = JSON.stringify([{ type: "text", text: JSON.stringify(VIEW) }]);
    expect(startedSubthreadOf(output)?.threadId).toBe(VIEW.threadId);
  });

  it("gives null for an answer that names no thread", () => {
    expect(startedSubthreadOf("thread 1 is not a subthread of this thread")).toBeNull();
    expect(startedSubthreadOf(JSON.stringify({ title: "x" }))).toBeNull();
    expect(startedSubthreadOf(undefined)).toBeNull();
  });

  it("carries the effort a subthread runs at", () => {
    expect(startedSubthreadOf(JSON.stringify({ threadId: "t1", title: "T", agent: "claude-code/haiku", effort: "high" }))).toMatchObject({
      agent: "claude-code/haiku",
      effort: "high",
    });
  });

  it("carries a read or sent thread's latest reply", () => {
    const output = JSON.stringify({ threadId: "t1", title: "Tests", lastReply: "  All green.  " });
    expect(startedSubthreadOf(output)).toEqual({ threadId: "t1", title: "Tests", lastReply: "All green." });
  });

  it("reads a thread_list answer's threads and total, skipping rows with no id", () => {
    const output = JSON.stringify({ threads: [{ threadId: "a", title: "A" }, { title: "no id" }], total: 7, next_cursor: "1" });
    expect(listedSubthreadsOf(output)).toEqual({ threads: [{ threadId: "a", title: "A" }], total: 7 });
    expect(listedSubthreadsOf(JSON.stringify({ threadId: "a" }))).toBeNull();
  });

  it("knows every subthread tool and nothing else", () => {
    for (const name of ["oren__thread_start", "oren__thread_send", "oren__thread_read", "oren__thread_stop", "oren__thread_list"]) {
      expect(isSubthreadTool(name)).toBe(true);
    }
    expect(isSubthreadTool("oren__artifact_create")).toBe(false);
  });

  it("keeps a thread_start row out of the 'called 3 tools' fold", () => {
    expect(kindIdOf(SUBTHREAD_START_TOOL)).toBe("subthread");
    expect(kindIdOf("oren__thread_read")).toBe("oren");
  });
});

describe("one-line summaries of the subthread tools", () => {
  it("names a start by its title, else by the brief's first line", () => {
    expect(formatToolArgs("oren__thread_start", { prompt: "Build it\nwith tests", title: "Endpoint" }, "/w")).toBe("Endpoint");
    expect(formatToolArgs("oren__thread_start", { prompt: "Build it\nwith tests" }, "/w")).toBe("Build it");
  });

  it("shows what a follow-up said", () => {
    expect(formatToolArgs("oren__thread_send", { thread_id: VIEW.threadId, message: "Also add tests." }, "/w")).toBe(
      "Also add tests.",
    );
  });

  it("names a read or a stop by the head of the thread's id", () => {
    expect(formatToolArgs("oren__thread_read", { thread_id: VIEW.threadId }, "/w")).toBe("7f3c2a10");
    expect(formatToolArgs("oren__thread_stop", { thread_id: VIEW.threadId }, "/w")).toBe("7f3c2a10");
  });
});

describe("a thread chip's model", () => {
  it("drops the agent, which the thread already implies", () => {
    expect(modelLabel("codex-cli/gpt-6-luna")).toBe("gpt-6-luna");
    expect(modelLabel("haiku")).toBe("haiku");
  });
});
