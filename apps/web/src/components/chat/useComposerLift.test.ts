import { describe, expect, it } from "vite-plus/test";

import { composerLift } from "./useComposerLift";

describe("where Delta's input row sits", () => {
  it("rises to sit right under a short thread's last row", () => {
    expect(composerLift({ overlayTop: 700, contentBottom: 300 })).toBe(400);
  });

  it("pins above the footer once rows reach the input", () => {
    expect(composerLift({ overlayTop: 700, contentBottom: 900 })).toBe(0);
  });
});
