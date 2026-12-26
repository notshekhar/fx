import { describe, expect, test } from "bun:test";

import { type Desk, type SeenWindow, surfacesOf } from "./surfaces.js";

const AREA = { x: 0, y: 33, width: 1500, height: 947 };
const DOCK = { x: 450, y: 925, width: 600, height: 55 };
const OREN = 7;

const window = (id: number, x: number, y: number, width: number, height: number): SeenWindow => ({ id, x, y, width, height });
const oren = window(OREN, 100, 400, 1000, 500);
const seen = (desk: Partial<Desk>) => surfacesOf({ area: AREA, dock: DOCK, windows: [], ...desk });
const spans = (id: string, desk: Partial<Desk>) => seen(desk).filter((surface) => surface.id.startsWith(id)).map(({ from, to, top }) => [from, to, top]);

describe("what a pet can stand on", () => {
  test("the bottom of the screen and the Dock are always there", () => {
    expect(seen({})).toEqual([
      { id: "screen", from: 0, to: 1500, top: 947 },
      { id: "dock", from: 450, to: 1050, top: 892 },
    ]);
  });

  test("a Dock at the side of the screen is no floor", () => {
    expect(seen({ dock: { x: 0, y: 200, width: 60, height: 600 } }).map(({ id }) => id)).toEqual(["screen"]);
  });

  test("only the part of an edge that no window in front of it hides", () => {
    const inFront = window(3, 500, 350, 200, 500);
    expect(spans(`window:${OREN}`, { windows: [inFront, oren] })).toEqual([[100, 500, 367], [700, 1100, 367]]);
    expect(spans(`window:${OREN}`, { windows: [oren, inFront] })).toEqual([[100, 1100, 367]]);
    expect(spans("window:3", { windows: [oren, window(3, 500, 600, 200, 200)] })).toEqual([]);
  });

  test("not a window that leaves no room above it, or is too narrow", () => {
    expect(spans("window", { windows: [window(1, 0, 33, 1500, 890), window(2, 0, 400, 90, 100)] })).toEqual([]);
  });

  test("counts from the corner of the screen the pet is on", () => {
    const area = { x: 1500, y: 0, width: 1000, height: 800 };
    expect(spans("window", { area, dock: null, windows: [window(1, 1400, 300, 400, 200)] })).toEqual([[0, 300, 300]]);
  });
});
