import { describe, expect, it } from "vitest";

import type { GitStatus } from "../../loop/transport";
import { hasIndexView } from "./scmGroups";

describe("availability", () => {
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
