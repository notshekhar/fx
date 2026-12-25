/** An agent whose program is not downloaded yet: the thread and Settings both say so while it is fetched. */
import { expect, test } from "bun:test";

import type { AcpRegistry } from "../agents/acpRegistry.js";
import type { OnProgress } from "../agents/nativeProgram.js";
import type { AgentRow } from "./handlers/agents.js";
import { harness, newThread, replyScript, waitFor } from "./testing.js";

function setup(ready: (onProgress?: OnProgress) => Promise<void>) {
  let missing = true;
  const programs = {
    isMissing: (agentId: string) => missing && agentId === "claude-code",
    ready: async (_agentId: string, onProgress?: OnProgress) => {
      await ready(onProgress);
      missing = false;
    },
    removeUnused: () => {},
  };
  const registry = { agents: async () => [] } as unknown as AcpRegistry;
  const h = harness(replyScript, undefined, {
    agents: { registry, programs, root: "", accountsRoot: "", env: () => ({}), openTerminal: async () => {}, writeTerminalScript: () => "" },
  });
  const claude = async (check: boolean) =>
    ((await h.core.call("agents.list", { check })) as AgentRow[]).find((row) => row.id === "claude-code")!;
  const downloaded = () => void (missing = false);
  return { ...h, claude, downloaded };
}

test("the list answers at once with the row downloading, then ready", async () => {
  const download = Promise.withResolvers<void>();
  const { claude } = setup(() => download.promise);
  expect((await claude(true)).busy).toBe("Downloading…");

  download.resolve();
  let row = await claude(false);
  await waitFor(() => (void claude(false).then((next) => (row = next)), row.busy === undefined));
  expect(row.error).toBeUndefined();
});

test("the row says how much has arrived, and only while it downloads", async () => {
  const download = Promise.withResolvers<void>();
  let arrive: OnProgress | undefined;
  const { claude } = setup((onProgress) => {
    arrive = onProgress;
    return download.promise;
  });
  expect((await claude(true)).downloaded).toBeUndefined();
  arrive?.(0.4567);
  expect(await claude(false)).toMatchObject({ busy: "Downloading…", downloaded: 0.45 });

  download.resolve();
  await Bun.sleep(5);
  expect((await claude(false)).downloaded).toBeUndefined();
});

test("a failed download shows on the row", async () => {
  const { claude } = setup(() => Promise.reject(new Error("offline")));
  await claude(true);
  await Bun.sleep(5);
  expect(await claude(false)).toMatchObject({ state: "error", error: "offline" });
});

test("the thread's first turn says it waits for a download; the next one doesn't", async () => {
  const { core, notes, ended, downloaded } = setup(async () => {});
  const sessionId = await newThread(core);
  const downloadNotes = () => notes.filter((note) => JSON.stringify(note.params).includes("Downloading the agent")).length;
  for (const input of ["hi", "again"]) {
    const done = ended(sessionId);
    await core.call("session.send", { sessionId, input });
    await done;
    expect(downloadNotes()).toBe(1);
    downloaded();
  }
});
