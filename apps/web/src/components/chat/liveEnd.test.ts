import { describe, expect, it } from "vite-plus/test";

import { followedScrollTop } from "./liveEnd";

describe("following the live end", () => {
  it("never pulls a parked view back down when the end moves up to it", () => {
    // The input sits up the window; a sent message moves the live end from
    // 7300 to 7380, still above the view at 7700: nothing moves.
    expect(followedScrollTop(7700, 7380, true)).toBeNull();
  });

  it("follows a parked view once the reply grows past the window", () => {
    expect(followedScrollTop(7700, 7900, true)).toBe(7900);
  });

  it("holds a view at the live end in both directions", () => {
    expect(followedScrollTop(7300, 7400, false)).toBe(7400);
    // A row leaving (the "Working" row) must not make the input rise.
    expect(followedScrollTop(7400, 7360, false)).toBe(7360);
  });

  it("leaves a view already at the live end alone", () => {
    expect(followedScrollTop(7300, 7300, false)).toBeNull();
    expect(followedScrollTop(7300, 7300, true)).toBeNull();
  });
});
