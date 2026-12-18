import { describe, expect, it } from "vite-plus/test";

import type { GitStatus } from "../../loop/transport";
import { hasIndexView } from "./scmGroups";

describe("availability", () => {
  it("has no index view for a folder of repositories", () => {
    // Staging is an operation on one index and this folder has none; it gets a
    // repository list instead, each entry driving its own panel.
    const workspace = {
      isRepo: true,
      isWorkspaceRoot: true,
      changes: [],
    } as unknown as GitStatus;
    expect(hasIndexView(workspace)).toBe(false);
  });

  it("has no index view on a shell too old to report changes", () => {
    const older = { isRepo: true } as unknown as GitStatus;
    expect(hasIndexView(older)).toBe(false);
    expect(hasIndexView(null)).toBe(false);
  });

  it("has an index view for an ordinary repository", () => {
    const repo = { isRepo: true, changes: [] } as unknown as GitStatus;
    expect(hasIndexView(repo)).toBe(true);
  });
});
