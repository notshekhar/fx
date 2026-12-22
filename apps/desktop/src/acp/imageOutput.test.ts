/** The shapes agents return images in, recorded from real threads (Claude, Grok) and codex-acp's MCP reporter. */
import { describe, expect, test } from "bun:test";
import type { SessionUpdate } from "@agentclientprotocol/sdk";

import { imageOutput, type OutputImage } from "./imageOutput.js";
import { TurnTranslator } from "./translate.js";

const png: OutputImage = { data: "aGk=", mediaType: "image/png" };
const claudeImage = { type: "image", source: { type: "base64", data: png.data, media_type: png.mediaType } };

function saver() {
  const saved: OutputImage[] = [];
  const save = (toolCallId: string, images: readonly OutputImage[]) => {
    saved.push(...images);
    return images.map((_, index) => `/kept/${toolCallId}-${index}.png`);
  };
  return { saved, save };
}

describe("imageOutput", () => {
  test.each([
    ["Claude", [claudeImage]],
    ["Grok", { type: "ReadFile", ImageContent: { data: png.data, mime_type: png.mediaType } }],
    ["Codex's MCP", { result: { content: [{ type: "image", data: png.data, mimeType: png.mediaType }] }, error: null }],
    ["ACP content", [{ type: "content", content: { type: "image", data: png.data, mimeType: png.mediaType } }]],
  ])("%s: the output is the kept file's path", (_agent, result) => {
    const { saved, save } = saver();
    expect(imageOutput(result, "call", save)).toBe("/kept/call-0.png");
    expect(saved).toEqual([png]);
  });

  test("text beside an image stays, above it", () => {
    expect(imageOutput([{ type: "text", text: "Screenshot taken" }, claudeImage], "call", saver().save)).toBe("Screenshot taken\n/kept/call-0.png");
  });

  test("a file oren can't keep is named by its type, never stored", () => {
    const pdf = { type: "document", source: { type: "base64", data: "JVBERi0=", media_type: "application/pdf" } };
    expect(imageOutput([pdf], "call", () => [])).toBe("[application/pdf]");
  });

  test("a result with no image is left to the caller", () => {
    for (const result of ["text", undefined, null, { ok: true }, [{ type: "text", text: "hi" }]]) {
      expect(imageOutput(result, "call", saver().save)).toBeNull();
    }
  });
});

test("a turn's read of an image reports the path, not the picture", () => {
  const { save } = saver();
  const translator = new TurnTranslator({ saveImages: save });
  const events = [
    { sessionUpdate: "tool_call", toolCallId: "r", title: "Read", name: "Read", kind: "read", status: "pending", rawInput: { file_path: "/tmp/a.png" } },
    { sessionUpdate: "tool_call_update", toolCallId: "r", status: "completed", rawOutput: [claudeImage] },
  ].flatMap((update) => translator.translate(update as SessionUpdate));
  expect(events.at(-1)).toEqual({ type: "tool-result", data: { toolCallId: "r", output: "/kept/r-0.png" } });
});
