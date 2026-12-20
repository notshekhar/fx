import { describe, expect, it } from "vitest";

import { gestureOf, screenPoint, textForKey } from "./deviceInput";

const rect = { left: 100, top: 50, width: 200, height: 400 };
const at = (clientX: number, clientY: number, time: number) => ({ clientX, clientY, time });

describe("gestureOf", () => {
  it("reads a short press that barely moved as a tap, as fractions of the screen", () => {
    expect(gestureOf(at(200, 150, 0), at(203, 152, 120), rect)).toEqual({ kind: "tap", point: { x: 0.5, y: 0.25 } });
  });

  it("reads a long press in place as a swipe that stays put for as long as it was held", () => {
    expect(gestureOf(at(200, 150, 0), at(201, 150, 800), rect)).toEqual({
      kind: "swipe",
      from: { x: 0.5, y: 0.25 },
      to: { x: 0.5, y: 0.25 },
      durationMs: 800,
    });
  });

  it("reads a drag as a swipe, with a quick flick slowed to a speed the device registers", () => {
    expect(gestureOf(at(200, 400, 0), at(200, 100, 20), rect)).toEqual({
      kind: "swipe",
      from: { x: 0.5, y: 0.875 },
      to: { x: 0.5, y: 0.125 },
      durationMs: 80,
    });
  });
});

describe("screenPoint", () => {
  it("clamps a drag that leaves the screen to its edge", () => {
    expect(screenPoint(at(50, 1000, 0), rect)).toEqual({ x: 0, y: 1 });
  });
});

describe("textForKey", () => {
  const key = (value: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean }> = {}) => ({
    key: value,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    ...mods,
  });

  it("types characters, Return and Delete, and leaves shortcuts to the app", () => {
    expect(textForKey(key("a"))).toBe("a");
    expect(textForKey(key("Enter"))).toBe("\n");
    expect(textForKey(key("Backspace"))).toBe("\b");
    expect(textForKey(key("c", { metaKey: true }))).toBeNull();
    expect(textForKey(key("Shift"))).toBeNull();
  });
});
