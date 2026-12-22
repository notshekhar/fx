import { describe, expect, it } from "vitest";
import type { ComposerSnapshot } from "./outgoingMessage";
import { joinSnapshots, rememberSentMessage, takeSentMessage } from "./sentMessages";

const snapshot = (prompt: string, imageIds: string[] = []) =>
  ({
    prompt,
    images: imageIds.map((id) => ({ id })),
    elementContexts: [],
    previewAnnotations: [],
    reviewComments: [],
    terminalContexts: [],
  }) as unknown as ComposerSnapshot;

describe("messages that come back to the composer", () => {
  it("returns what the composer held, once", () => {
    rememberSentMessage("a", snapshot("look", ["img"]));
    expect(takeSentMessage({ id: "a", text: "look" }).images).toHaveLength(1);
    expect(takeSentMessage({ id: "a", text: "look" })).toEqual(snapshot("look"));
  });

  it("joins them in order, a blank line apart, skipping empty prompts", () => {
    const joined = joinSnapshots([snapshot("one", ["a"]), snapshot(""), snapshot("two", ["b"])]);
    expect(joined.prompt).toBe("one\n\ntwo");
    expect(joined.images.map((image) => image.id)).toEqual(["a", "b"]);
  });

  it("forgets all but the latest", () => {
    rememberSentMessage("old", snapshot("old", ["img"]));
    for (let i = 0; i < 20; i++) rememberSentMessage(`m${i}`, snapshot(`${i}`));
    expect(takeSentMessage({ id: "old", text: "old" }).images).toEqual([]);
  });
});
