/** The handoff text: what an agent session that missed part of a thread is told. */
import { describe, expect, test } from "bun:test";

import type { TranscriptMessage, TranscriptPart } from "@oren/transcript";

import { handoffFor, type HandoffInput } from "./handoff.js";

const handoffText = (input: HandoffInput) => handoffFor(input)?.text;

function message(id: string, role: TranscriptMessage["role"], ...parts: TranscriptPart[]): TranscriptMessage {
  return { id, role, parts, metadata: { createdAt: 0 } };
}
const said = (id: string, role: "user" | "assistant", text: string) => message(id, role, { type: "text", text, state: "done" });
const compaction = (id: string, summary: string) =>
  message(id, "assistant", { type: "data-compaction", data: { running: false, reason: "manual", summary } });

const chat = [said("u1", "user", "first question"), said("a1", "assistant", "first answer"), said("u2", "user", "second question"), said("a2", "assistant", "second answer")];

describe("handoff", () => {
  test("a session that saw none of the thread gets all of it", () => {
    const text = handoffText({ threadId: "t", history: chat, seenId: null })!;
    expect(text).toStartWith("This thread's conversation so far is below.");
    expect(text).toContain("User: first question\n\nAssistant: first answer\n\nUser: second question\n\nAssistant: second answer");
  });

  test("a session that saw part of it gets only what came after", () => {
    const text = handoffText({ threadId: "t", history: chat, seenId: "a1" })!;
    expect(text).toStartWith("Another agent answered in this thread since your last turn.");
    expect(text).toContain("User: second question\n\nAssistant: second answer");
    expect(text).not.toContain("first question");
  });

  test("nothing is owed to a session that saw it all, or for a thread with nothing said yet", () => {
    expect(handoffText({ threadId: "t", history: chat, seenId: "a2" })).toBeUndefined();
    expect(handoffText({ threadId: "t", history: [], seenId: null })).toBeUndefined();
  });

  test("a compaction's summary stands in for everything before it", () => {
    const history = [...chat, compaction("c1", "They asked two questions."), said("u3", "user", "third question"), said("a3", "assistant", "third answer")];
    const text = handoffText({ threadId: "t", history, seenId: null })!;
    expect(text).toContain("Summary of the conversation before this point:\nThey asked two questions.");
    expect(text).toContain("User: third question\n\nAssistant: third answer");
    expect(text).not.toContain("first question");
  });

  test("a compaction since the session's last turn also stands in for what it missed", () => {
    const history = [...chat, compaction("c1", "They asked two questions."), said("u3", "user", "third question")];
    const text = handoffText({ threadId: "t", history, seenId: "a1" })!;
    expect(text).toContain("They asked two questions.");
    expect(text).not.toContain("second question");
  });

  test("past the cap the newest messages are kept, and it says how many earlier ones were left out", () => {
    const long = (n: number) => said(`m${n}`, n % 2 ? "assistant" : "user", `${n} `.repeat(300));
    const history = Array.from({ length: 10 }, (_, n) => long(n));
    // 500 tokens = 2,000 characters: three of the ~610-character lines fit.
    const text = handoffText({ threadId: "thread-1", history, seenId: null, tokenCap: 500 })!;
    expect(text).toContain("(7 earlier messages are left out: thread_read with thread_id thread-1 and `last` shows them.)");
    expect(text).toContain("9 9 9");
    expect(text).not.toContain("6 6 6");
  });

  test("a newest message longer than the cap keeps its end", () => {
    const history = [said("u1", "user", `start ${"x".repeat(5_000)} end`)];
    const text = handoffText({ threadId: "t", history, seenId: null, tokenCap: 100 })!;
    expect(text).toContain("x end");
    expect(text).not.toContain("start");
  });
});
