import { describe, expect, it } from "vite-plus/test";

import { composerMenuPlacement } from "./composerMenuPlacement";

const anchor = (top: number, height = 40) => ({ top, bottom: top + height, left: 300, width: 700 });

describe("where the composer's menus open", () => {
  it("opens above an input at the bottom of the window", () => {
    expect(composerMenuPlacement(anchor(800), 900)).toMatchObject({ side: "above", bottom: 108, maxHeight: 776 });
  });

  it("opens below an input high in the window, sized to fit under it", () => {
    // A new thread: the input is at the top, with no room above for the menu.
    expect(composerMenuPlacement(anchor(60), 900)).toEqual({ side: "below", top: 108, left: 300, width: 700, maxHeight: 776 });
  });

  it("stays above when there's room for the whole list, even if below has more", () => {
    expect(composerMenuPlacement(anchor(340), 1400).side).toBe("above");
  });
});
