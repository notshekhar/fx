import { describe, expect, it } from "vite-plus/test";

import { resolveTimelineMinimapCurrentIndex, resolveTimelineMinimapNavigationInteractive } from "./MessagesTimeline.logic";
import { markMinimapInView, type TimelineMinimapItem } from "./TimelineMinimap";

const bounds = (...tops: (number | null)[]) => tops.map((top) => ({ top, height: 100 }));

describe("the message the reader is at", () => {
  it("is the first one on screen", () => {
    expect(resolveTimelineMinimapCurrentIndex({ scrollTop: 250, scrollBottom: 900, itemBounds: bounds(0, 200, 400) })).toBe(1);
  });

  it("is the last one above the view when none is on screen", () => {
    expect(resolveTimelineMinimapCurrentIndex({ scrollTop: 1000, scrollBottom: 1500, itemBounds: bounds(0, 400, 2000) })).toBe(1);
  });

  it("skips rows the list hasn't measured", () => {
    expect(resolveTimelineMinimapCurrentIndex({ scrollTop: 0, scrollBottom: 500, itemBounds: bounds(null, 300) })).toBe(1);
  });
});

describe("previous/next buttons", () => {
  it("take the pointer only when the gutter can hold them", () => {
    expect(resolveTimelineMinimapNavigationInteractive(0)).toBe(false);
    expect(resolveTimelineMinimapNavigationInteractive(40)).toBe(true);
  });
});

describe("marking ticks in view", () => {
  const item = (id: string, rowIndex: number): TimelineMinimapItem => ({ id, rowIndex, userText: id, assistantText: null });

  it("brightens the ticks on screen, leaves unchanged ones alone, and says where the reader is", () => {
    // Only `dataset` is touched, so a plain object stands in for each tick.
    const tick = () => ({ dataset: {} as DOMStringMap }) as HTMLSpanElement;
    const strips = new Map([
      ["a", tick()],
      ["b", tick()],
    ]);
    strips.get("a")!.dataset.inView = "false";
    const tops = [0, 600];
    const state = { scroll: 500, scrollLength: 400, positionAtIndex: (i: number) => tops[i], sizeAtIndex: () => 100 };

    const current = markMinimapInView([item("a", 0), item("b", 1)], strips, state);

    expect(current).toBe(1);
    expect(strips.get("a")!.dataset.inView).toBe("false");
    expect(strips.get("b")!.dataset.inView).toBe("true");
  });
});
