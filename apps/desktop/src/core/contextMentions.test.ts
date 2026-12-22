/**
 * `@` thread/project/model and `#` PR references: written as oren-context links
 * by the composer, told to the agent after the message by oren core.
 */
import { describe, expect, test } from "bun:test";

import { contextLinkText, findContextLinks, parseContextHref } from "@oren/transcript";

import { harness, newThread, replyScript } from "./testing.js";

describe("context references", () => {
  test("a link round-trips its kind, value and extras, and odd labels stay one link", () => {
    const text = contextLinkText({ kind: "pr", value: "42", params: { url: "https://github.com/o/r/pull/42", branch: "feat/x y" } }, "#42 Fix [login]");
    const [link] = findContextLinks(`see ${text} please`);
    expect(link).toMatchObject({ kind: "pr", value: "42", label: "#42 Fix login", params: { branch: "feat/x y" } });
    expect(link?.source).toBe(text);
    expect(parseContextHref("oren-context://project/%2FUsers%2Fme%2Fapp")).toEqual({ kind: "project", value: "/Users/me/app", params: {} });
    expect(parseContextHref("oren-context://bogus/1")).toBeNull();
    expect(findContextLinks("[a.ts](src/a.ts) [x](https://x.dev)")).toEqual([]);
  });

  test("the agent gets the message as written, then what each reference means", async () => {
    const { core, agents, ended } = harness(replyScript);
    const other = await newThread(core);
    await core.call("session.rename", { sessionId: other, name: "Login bug" });
    const id = await newThread(core);
    const input = [
      "Compare",
      contextLinkText({ kind: "thread", value: other, params: {} }, "Login bug"),
      "with",
      contextLinkText({ kind: "project", value: "/Users/me/api", params: {} }, "api"),
      "ask",
      contextLinkText({ kind: "model", value: "claude-code/haiku", params: {} }, "Haiku"),
      "and see",
      contextLinkText({ kind: "pr", value: "7", params: { url: "https://github.com/o/r/pull/7", branch: "fix-login" } }, "#7 Fix login"),
    ].join(" ");
    const finished = ended(id);
    await core.call("session.send", { sessionId: id, input });
    await finished;

    const blocks = agents[0]!.lastPrompt.flatMap((block) => (block.type === "text" ? [block.text] : []));
    expect(blocks[0]).toBe(input);
    const context = blocks.at(-1)!;
    expect(context).toStartWith("<oren_context>");
    expect(context).toContain(`thread_id: ${other}`);
    expect(context).toContain("title: Login bug");
    expect(context).toContain(`oren's thread_read tool ({"thread_id": "${other}"`);
    expect(context).toContain("path: /Users/me/api");
    expect(context).toContain("id: claude-code/haiku");
    expect(context).toContain("url: https://github.com/o/r/pull/7");
    expect(context).toContain("branch: fix-login");
    expect(context).toContain("title: Fix login");
    await core.stop();
  });

  test("a message without references goes alone", async () => {
    const { core, agents, ended } = harness(replyScript);
    const id = await newThread(core);
    const finished = ended(id);
    await core.call("session.send", { sessionId: id, input: "plain [a.ts](src/a.ts)" });
    await finished;
    expect(agents[0]!.lastPrompt).toEqual([{ type: "text", text: "plain [a.ts](src/a.ts)" }]);
    await core.stop();
  });
});
