/**
 * Antigravity's generated images, found where it saves them, and the
 * `generate_image` call that reports nothing over ACP ending with the image's
 * path — updates in the shape recorded from antigravity 1.5.32 (2026-12-20).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { TranscriptMessage } from "@oren/transcript";

import { antigravityImageFinder, withSavedImages } from "./generatedImages.js";
import { TurnTranslator } from "./translate.js";

const SESSION = "02450143-2ab2-41a1-b3ba-2e4332d36f35";
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A GEMINI_HOME holding these files in the session's brain folder. */
function geminiHome(files: readonly string[]): { home: string; folder: string } {
  const home = mkdtempSync(join(tmpdir(), "oren-gemini-"));
  dirs.push(home);
  const folder = join(home, "antigravity-cli", "brain", SESSION);
  mkdirSync(folder, { recursive: true });
  for (const file of files) writeFileSync(join(folder, file), "");
  return { home, folder };
}

describe("Antigravity's generated images", () => {
  test("the newest save of the named image since the call began, and nothing older or of another name", () => {
    const since = 1_797_708_790_000;
    const { home, folder } = geminiHome([
      `red_circle_${since - 60_000}.jpg`,
      `red_circle_${since + 9_592}.jpg`,
      `red_circle_${since + 2_000}.png`,
      `blue_square_${since + 20_000}.jpg`,
      "red_circle.md",
    ]);
    const find = antigravityImageFinder({ GEMINI_HOME: home }, SESSION);
    expect(find("red_circle", since)).toBe(join(folder, `red_circle_${since + 9_592}.jpg`));
    expect(find("green_dot", since)).toBeUndefined();
    expect(antigravityImageFinder({ GEMINI_HOME: home }, "another-session")("red_circle", since)).toBeUndefined();
  });

  test("a generate_image call that reports no output ends with the saved image's path", () => {
    const { home, folder } = geminiHome([`red_circle_${Date.now() + 1_000}.jpg`]);
    const translator = new TurnTranslator({ findImage: antigravityImageFinder({ GEMINI_HOME: home }, SESSION) });
    const id = "d6019135-403d-4c52-b2b2-3c3ed4040003:call_11131328646613273103";
    const input = { AspectRatio: "1:1", ImageName: "red_circle", Prompt: "A red circle on white" };
    const updates = [
      { sessionUpdate: "tool_call", toolCallId: id, name: "generate_image", status: "pending", kind: "other", title: "Run generate_image", rawInput: input },
      { sessionUpdate: "tool_call_update", toolCallId: id, name: "generate_image", status: "completed", kind: "other", title: "Run generate_image", rawInput: input },
    ];
    const events = updates.flatMap((update) => translator.translate(update as SessionUpdate));
    expect(events.at(-1)).toEqual({ type: "tool-result", data: { toolCallId: id, output: expect.stringMatching(new RegExp(`^${folder}/red_circle_\\d+\\.jpg$`)) } });
  });

  test("a thread stored before oren looked for images gets each image call's saved file when it loads", () => {
    const start = 1_797_709_980_873;
    const { home, folder } = geminiHome([`classic_cowboy_golden_hour_${start + 17_613}.jpg`]);
    const call = (toolCallId: string, ImageName: string, state = "output-available") => ({
      type: "tool-generate_image",
      toolCallId,
      toolName: "generate_image",
      state,
      output: "",
      clock: { start, end: start + 17_700 },
      input: { AspectRatio: "16:9", ImageName, Prompt: "A cowboy at golden hour" },
    });
    const stored = [
      { id: "u1", role: "user", parts: [{ type: "text", text: "a cowboy" }], metadata: {} },
      { id: "a1", role: "assistant", parts: [call("c1", "classic_cowboy_golden_hour"), call("c2", "never_saved"), call("c3", "classic_cowboy_golden_hour", "output-error")], metadata: {} },
    ] as unknown as TranscriptMessage[];
    const [user, reply] = withSavedImages(stored, antigravityImageFinder({ GEMINI_HOME: home }, SESSION));
    expect(user).toBe(stored[0]!);
    expect(reply?.parts.map((part) => (part as { output?: string }).output)).toEqual([
      join(folder, `classic_cowboy_golden_hour_${start + 17_613}.jpg`),
      "",
      "",
    ]);
  });
});
