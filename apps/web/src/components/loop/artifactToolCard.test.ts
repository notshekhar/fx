import { describe, expect, it } from "vitest";

import { artifactToolCard, isArtifactLookupTool, listedArtifactsOf } from "./artifactToolCard";
import type { LoopToolEntry } from "./loopEntry";

const summary = {
  id: "0f8fad5b-d9cb-469f-a165-70867728950e",
  sessionId: "s1",
  title: "Pricing page",
  kind: "html",
  language: null,
  version: 2,
  createdAt: 1,
  updatedAt: 2,
};
const json = JSON.stringify(summary, null, 2);

const tool = (overrides: Partial<LoopToolEntry>): LoopToolEntry => ({
  name: "oren__artifact_create",
  args: { title: "Pricing page", kind: "html", content: "<html></html>" },
  output: json,
  isError: false,
  isPartial: false,
  ...overrides,
});

const expected = { id: summary.id, title: "Pricing page", kind: "html", version: 2 };

describe("artifactToolCard", () => {
  it("reads the plain JSON result", () => {
    expect(artifactToolCard(tool({}))).toEqual(expected);
  });

  it("reads a result an adapter fenced for display", () => {
    expect(artifactToolCard(tool({ output: `\`\`\`json\n${json}\n\`\`\`` }))).toEqual(expected);
  });

  it("reads a result passed on as the MCP content array", () => {
    const output = JSON.stringify([{ type: "text", text: json }]);
    expect(artifactToolCard(tool({ output }))).toEqual(expected);
    expect(artifactToolCard(tool({ output: JSON.stringify({ content: [{ type: "text", text: json }] }) }))).toEqual(
      expected,
    );
  });

  it("falls back to an update's own arguments when the result is unreadable", () => {
    const card = artifactToolCard(
      tool({ name: "oren__artifact_update", args: { id: "abc", content: "x", title: "New" }, output: "done" }),
    );
    expect(card).toEqual({ id: "abc", title: "New", kind: null, version: null });
  });

  it("has no card while running, after an error, or for other tools", () => {
    expect(artifactToolCard(tool({ isPartial: true, output: "" }))).toBeNull();
    expect(artifactToolCard(tool({ isError: true, output: "kind must be one of …" }))).toBeNull();
    expect(artifactToolCard(tool({ name: "oren__artifact_read" }))).toBeNull();
    expect(artifactToolCard(tool({ output: "no json here" }))).toBeNull();
  });
});

describe("an artifact_list answer", () => {
  it("lists each artifact's chip and the total beyond the page", () => {
    const output = JSON.stringify({
      artifacts: [{ id: "a", title: "Page", kind: "html", version: 2 }, { title: "no id" }, { id: "b", title: "", kind: "pdf" }],
      total: 9,
      next_cursor: "3",
    });
    expect(listedArtifactsOf(output)).toEqual({
      artifacts: [
        { id: "a", title: "Page", kind: "html", version: 2 },
        { id: "b", title: "Artifact", kind: null, version: null },
      ],
      total: 9,
    });
  });

  it("is not read from anything but a list", () => {
    expect(listedArtifactsOf(JSON.stringify({ id: "a" }))).toBeNull();
    expect(isArtifactLookupTool("oren__artifact_read")).toBe(true);
    expect(isArtifactLookupTool("oren__artifact_create")).toBe(false);
  });
});
