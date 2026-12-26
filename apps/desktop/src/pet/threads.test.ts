import { describe, expect, test } from "bun:test";

import { type PetNews, type PetThreads, ThreadWatch } from "./threads.js";

function watch() {
  const said: PetThreads[] = [];
  const news: PetNews[] = [];
  const threads = new ThreadWatch({ sessionRow: async (id) => ({ name: `Thread\n ${id}` }), onChange: (now) => said.push(now), onNews: (one) => news.push(one) });
  const status = (sessionId: string, running: boolean, outcome?: string) => threads.tap({ method: "session.status", params: { sessionId, change: "running", running, ...(outcome ? { outcome } : {}) } });
  const part = (sessionId: string, type: string, id: string) => threads.tap({ method: "session.event", params: { sessionId, part: { type, data: { id } } } });
  return { threads, said, news, status, part, settle: () => Bun.sleep(0) };
}

describe("what the threads are doing", () => {
  test("working while a turn runs, and news when it ends by itself", async () => {
    const { said, news, status, settle } = watch();
    status("a", true);
    await settle();
    status("a", false, "done");
    await settle();
    expect(said).toEqual([
      { mood: "working", count: 1, sessionId: "a", title: "Thread a" },
      { mood: "idle", count: 0, sessionId: null, title: "" },
    ]);
    expect(news).toEqual([{ news: "done", sessionId: "a", title: "Thread a" }]);
  });

  test("a turn the person stopped is no news, a failed one is", async () => {
    const { news, status, settle } = watch();
    status("a", true);
    status("a", false, "cancelled");
    status("b", true);
    status("b", false, "error");
    await settle();
    expect(news.map(({ news: what, sessionId }) => [what, sessionId])).toEqual([["failed", "b"]]);
  });

  test("a thread that asks comes before the ones that work, until it is answered", async () => {
    const { said, status, part, settle } = watch();
    status("a", true);
    status("b", true);
    part("a", "prompt", "p1");
    await settle();
    expect(said.at(-1)).toMatchObject({ mood: "needsYou", count: 1, sessionId: "a" });
    part("a", "prompt-settled", "p1");
    await settle();
    expect(said.at(-1)).toMatchObject({ mood: "working", count: 2, sessionId: "b" });
  });

  test("a turn that ends takes its questions with it", async () => {
    const { said, status, part, settle } = watch();
    status("a", true);
    part("a", "prompt", "p1");
    status("a", false, "cancelled");
    await settle();
    expect(said.at(-1)).toMatchObject({ mood: "idle" });
  });

  test("a sign-in is no thread, and nothing is said twice", async () => {
    const { threads, said, status, part, settle } = watch();
    part("agent:codex", "prompt", "p1");
    status("a", true);
    status("a", true);
    await settle();
    expect(said).toHaveLength(1);
    threads.tellAgain();
    await settle();
    expect(said).toHaveLength(2);
  });
});
