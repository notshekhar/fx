import { describe, expect, it } from "vite-plus/test";

import { centreSquare } from "./customAvatar";

describe("centreSquare", () => {
  it("crops a wide photo to its middle", () => {
    expect(centreSquare(400, 300)).toEqual({ sx: 50, sy: 0, side: 300 });
  });

  it("crops a tall photo to its middle", () => {
    expect(centreSquare(300, 500)).toEqual({ sx: 0, sy: 100, side: 300 });
  });
});
