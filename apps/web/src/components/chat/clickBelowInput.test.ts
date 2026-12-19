import { describe, expect, test } from "bun:test";

import { isClickBelowInput } from "./clickBelowInput";

const blank = { closest: () => null };
const button = { closest: () => ({}) };
const insideDock = { closest: () => null };
/** The input's box ends 400px down the window. */
const dock = {
  contains: (node: unknown) => node === insideDock,
  getBoundingClientRect: () => ({ bottom: 400 }),
};

type Target = Parameters<typeof isClickBelowInput>[0]["target"];

/** A left click at `clientY` on `target`, 10px in from its left edge unless said otherwise. */
type Extra = { button?: number; offsetX?: number };
function clickAt(clientY: number, target: Target, more: Extra = {}) {
  return { button: 0, offsetX: 10, clientY, target, ...more };
}

describe("a click on the canvas below the input", () => {
  test("anywhere in the blank room below it focuses the input", () => {
    expect(isClickBelowInput(clickAt(401, blank), dock)).toBe(true);
    expect(isClickBelowInput(clickAt(900, blank), dock)).toBe(true);
  });

  test("above the input it is a click on the conversation, not a request to type", () => {
    expect(isClickBelowInput(clickAt(399, blank), dock)).toBe(false);
  });

  test("the input's own clicks, controls and right clicks are left alone", () => {
    expect(isClickBelowInput(clickAt(500, insideDock), dock)).toBe(false);
    expect(isClickBelowInput(clickAt(500, button), dock)).toBe(false);
    expect(isClickBelowInput(clickAt(500, blank, { button: 2 }), dock)).toBe(false);
  });

  test("dragging the canvas's scrollbar is left alone", () => {
    const canvas = { clientWidth: 800, closest: () => null };
    expect(isClickBelowInput(clickAt(500, canvas, { offsetX: 805 }), dock)).toBe(false);
    expect(isClickBelowInput(clickAt(500, canvas, { offsetX: 400 }), dock)).toBe(true);
  });

  test("with no input on screen there is nothing to focus", () => {
    expect(isClickBelowInput(clickAt(500, blank), null)).toBe(false);
  });
});
