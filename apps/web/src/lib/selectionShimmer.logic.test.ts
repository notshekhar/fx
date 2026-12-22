import { expect, test } from "bun:test";

import { asTallAs, clipPathOf, intersect, linesOf, type Box } from "./selectionShimmer.logic";

const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });

test("pieces of one line become one box, whatever order they come in", () => {
  const text = box(0, 0, 50, 24);
  const code = box(50, 2, 90, 22);
  const nextLine = box(0, 24, 40, 48);
  expect(linesOf([nextLine, text, code])).toEqual([box(0, 0, 90, 24), nextLine]);
});

test("a glyph's box grows to its line, and never shrinks", () => {
  expect(asTallAs(box(0, 4, 50, 20), 24)).toEqual(box(0, 0, 50, 24));
  expect(asTallAs(box(0, 4, 50, 20), 0)).toEqual(box(0, 4, 50, 20));
});

test("what is scrolled out of view is cut off", () => {
  expect(intersect(box(0, 0, 10, 10), box(5, 5, 20, 20))).toEqual(box(5, 5, 10, 10));
  expect(intersect(box(0, 0, 10, 10), box(0, 10, 10, 20))).toBeNull();
});

test("the shape is measured from its own corner", () => {
  expect(clipPathOf([box(10, 20, 30, 40)], box(10, 20, 30, 40))).toBe('path("M0 0H20V20H0Z")');
});

test("a DOMRect, whose sides are getters, works as a box", () => {
  class Rect implements Box {
    get left() { return 0; }
    get top() { return 4; }
    get right() { return 50; }
    get bottom() { return 20; }
  }
  expect(asTallAs(new Rect(), 24)).toEqual(box(0, 0, 50, 24));
});
