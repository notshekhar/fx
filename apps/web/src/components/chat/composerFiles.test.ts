import { describe, expect, it } from "vitest";

import { acceptedEffect } from "./composerFiles";

describe("a file dragged in", () => {
  it("is copied wherever its source allows that", () => {
    expect((["all", "copy", "copyLink", "copyMove", "uninitialized"] as const).map(acceptedEffect)).toEqual(Array(5).fill("copy"));
  });

  it("is taken from a source that allows no copy, instead of being refused", () => {
    expect(acceptedEffect("move")).toBe("move");
    expect(acceptedEffect("linkMove")).toBe("move");
    expect(acceptedEffect("link")).toBe("link");
  });
});
