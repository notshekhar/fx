import { describe, expect, it } from "vite-plus/test";

import { chromeScaleFor } from "./titleBarScale";

describe("the title bar against page zoom", () => {
  it("shrinks its CSS size as the page zooms in, so it stays the same on screen", () => {
    expect(chromeScaleFor(1)).toBe(1);
    expect(chromeScaleFor(1.25)).toBe(0.8);
    expect(chromeScaleFor(0.5)).toBe(2);
  });

  it("falls back to no scaling for a zoom it cannot use", () => {
    expect(chromeScaleFor(0)).toBe(1);
    expect(chromeScaleFor(Number.NaN)).toBe(1);
  });
});
