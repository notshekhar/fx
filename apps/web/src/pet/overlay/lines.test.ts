import { describe, expect, test } from "bun:test";

import type { PetThreads } from "../../loop/transport/desktopBridge";
import { Lines } from "./lines";

const working = (...sessionIds: string[]): PetThreads => ({ mood: sessionIds.length ? "working" : "idle", sessionIds, title: "Fix it" });
const isDone = (sessionId: string) => ({ news: "done", sessionId, title: "Fix it" }) as const;

describe("what it says about your threads", () => {
  test("done, until the same thread is at work again", () => {
    const lines = new Lines();
    lines.tellThreads(working("a"));
    lines.tellThreads(working());
    lines.tellNews(isDone("a"), 0);
    expect(lines.at(100)?.label).toBe("Done");
    lines.tellThreads(working("a"));
    expect(lines.at(200)).toMatchObject({ look: "working", label: "Working", sessionId: "a" });
  });

  test("done stays while others work, and is gone after a while", () => {
    const lines = new Lines();
    lines.tellNews(isDone("a"), 0);
    lines.tellThreads(working("b", "c"));
    expect(lines.at(100)?.label).toBe("Done");
    expect(lines.at(9001)?.label).toBe("2 threads working");
  });

  test("a thread that waits for you comes first", () => {
    const lines = new Lines();
    lines.tellNews(isDone("a"), 0);
    lines.tellThreads({ mood: "needsYou", sessionIds: ["b"], title: "Which one?" });
    expect(lines.at(100)).toMatchObject({ label: "Needs you", sessionId: "b" });
  });
});
