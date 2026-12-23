import { describe, expect, it } from "vitest";

import {
  resolveMinimapIndexFromPointer,
  resolveMinimapMaxScroll,
  resolveMinimapRailHeight,
  revealOnMinimap,
} from "./timeline/minimapGeometry";
import { resolveMinimapPlace, type TimelineMinimapItem } from "./timeline/minimapItems";

describe("where the reader is", () => {
  const items = (count: number): TimelineMinimapItem[] =>
    Array.from({ length: count }, (_, rowIndex) => ({ id: `${rowIndex}`, rowIndex, userText: null, assistantText: null }));
  const at = (scroll: number, scrollLength: number, ...tops: (number | undefined)[]) =>
    resolveMinimapPlace(items(tops.length), {
      scroll,
      scrollLength,
      positionAtIndex: (index) => tops[index],
      sizeAtIndex: () => 100,
    });

  it("is every prompt on screen", () => {
    expect(at(250, 400, 0, 200, 400, 900)).toEqual({ first: 1, last: 2 });
  });

  it("is the last one above the view when none is on screen", () => {
    expect(at(1000, 500, 0, 400, 2000)).toEqual({ first: 1, last: 1 });
  });

  it("skips rows the list hasn't placed", () => {
    expect(at(0, 500, undefined, 300)).toEqual({ first: 1, last: 1 });
    expect(at(0, 500, undefined)).toBeNull();
  });
});

describe("the rail", () => {
  it("shows every tick until a hundred, then scrolls", () => {
    expect(resolveMinimapRailHeight(5, 2000)).toBe(40);
    expect(resolveMinimapRailHeight(1000, 2000)).toBe(800);
    expect(resolveMinimapMaxScroll(100, 800)).toBe(0);
    expect(resolveMinimapMaxScroll(1000, 800)).toBe(7200);
  });

  it("shows only whole ticks that fit a low window", () => {
    expect(resolveMinimapRailHeight(1000, 700)).toBe(568);
    expect(resolveMinimapRailHeight(1000, 50)).toBe(0);
  });

  it("finds the tick under the pointer, scrolled and zoomed", () => {
    const rail = { itemCount: 1000, railHeight: 800, scrollTop: 400 };
    expect(resolveMinimapIndexFromPointer({ ...rail, rail: { top: 100, height: 800 }, pointerY: 104 })).toBe(50);
    expect(resolveMinimapIndexFromPointer({ ...rail, rail: { top: 100, height: 1600 }, pointerY: 916 })).toBe(101);
    expect(resolveMinimapIndexFromPointer({ ...rail, scrollTop: 7200, rail: { top: 100, height: 800 }, pointerY: 9999 })).toBe(999);
  });

  it("stays put while the prompts on screen are on it, and follows when they leave", () => {
    const rail = { itemCount: 1000, height: 800, scrollTop: 400 };
    expect(revealOnMinimap({ first: 60, last: 62 }, rail)).toBe(400);
    expect(revealOnMinimap({ first: 20, last: 20 }, rail)).toBe(136);
    expect(revealOnMinimap({ first: 160, last: 161 }, rail)).toBe(520);
    expect(revealOnMinimap({ first: 0, last: 0 }, rail)).toBe(0);
    expect(revealOnMinimap({ first: 999, last: 999 }, rail)).toBe(7200);
  });
});
