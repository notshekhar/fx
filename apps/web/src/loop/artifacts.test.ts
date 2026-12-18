import { describe, expect, it } from "vite-plus/test";

import { artifactFromEvent, newerArtifact, upsertArtifact, type Artifact } from "./artifacts";

const artifact = (overrides: Partial<Artifact> = {}): Artifact => ({
  id: "a1",
  sessionId: "s1",
  cwd: "/work",
  title: "Report",
  kind: "html",
  language: null,
  content: "<p>hi</p>",
  version: 1,
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

describe("artifactFromEvent", () => {
  it("reads the artifact core sends as a seq-0 part", () => {
    const data = artifact();
    expect(artifactFromEvent({ sessionId: "s1", seq: 0, part: { type: "artifact", data } })).toEqual(data);
  });

  it("ignores other parts and malformed artifacts", () => {
    expect(artifactFromEvent({ sessionId: "s1", seq: 3, part: { type: "text-delta", data: "x" } })).toBeNull();
    expect(artifactFromEvent({ sessionId: "s1", seq: 0, part: { type: "artifact", data: { id: "a1" } } })).toBeNull();
    expect(
      artifactFromEvent({ sessionId: "s1", seq: 0, part: { type: "artifact", data: artifact({ kind: "pdf" as never }) } }),
    ).toBeNull();
    expect(artifactFromEvent({ sessionId: "s1", seq: 0, part: null })).toBeNull();
  });
});

describe("newerArtifact", () => {
  it("keeps the higher version whichever arrives last", () => {
    const v2 = artifact({ version: 2 });
    const v3 = artifact({ version: 3 });
    expect(newerArtifact(v3, v2)).toBe(v3);
    expect(newerArtifact(v2, v3)).toBe(v3);
    expect(newerArtifact(null, v2)).toBe(v2);
  });
});

describe("upsertArtifact", () => {
  it("appends a new artifact and replaces a known one in place", () => {
    const first = artifact({ id: "a1" });
    const second = artifact({ id: "a2" });
    const list = upsertArtifact(upsertArtifact([], first), second);
    expect(list.map((entry) => entry.id)).toEqual(["a1", "a2"]);

    const updated = artifact({ id: "a1", version: 2, title: "Renamed" });
    expect(upsertArtifact(list, updated)).toEqual([updated, second]);
  });

  it("returns the same list when the incoming copy is stale", () => {
    const list = [artifact({ version: 4 })];
    expect(upsertArtifact(list, artifact({ version: 3 }))).toBe(list);
  });
});
