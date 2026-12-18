import { describe, expect, it } from "vite-plus/test";

import { INTERFACE_BASE_ZOOM, INTERFACE_SCALES, nextCanvasZoom } from "./zoom";

describe("canvas zoom", () => {
  it("walks Chrome's ladder and stops at its ends", () => {
    expect(nextCanvasZoom(1, "in")).toBe(1.1);
    expect(nextCanvasZoom(1, "out")).toBe(0.9);
    expect(nextCanvasZoom(2, "in")).toBe(2);
    expect(nextCanvasZoom(0.5, "out")).toBe(0.5);
    expect(nextCanvasZoom(1.5, "reset")).toBe(1);
  });

  it("never offers an interface larger than the default", () => {
    expect(Math.max(...INTERFACE_SCALES)).toBe(1);
    expect(INTERFACE_BASE_ZOOM).toBeCloseTo(0.9129, 3);
  });
});
