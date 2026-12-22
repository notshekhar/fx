import { expect, test } from "bun:test";

import { loweredLimits, sizeProblems } from "./check-file-size.js";

test("a new file may not pass the limit, and a listed one may not grow", () => {
    const limits = { "old.ts": 2_000 };
    expect(sizeProblems({ "new.ts": 700, "old.ts": 2_000 }, limits)).toEqual([]);
    expect(sizeProblems({ "new.ts": 701 }, limits)[0]).toStartWith("new.ts: 701 lines");
    expect(sizeProblems({ "old.ts": 2_001 }, limits)[0]).toStartWith("old.ts: 2001 lines");
});

test("updating the list only lowers it, and drops files that are short now or gone", () => {
    const limits = { "shrunk.ts": 2_000, "grown.ts": 900, "short.ts": 1_000, "gone.ts": 800 };
    expect(loweredLimits({ "shrunk.ts": 1_500, "grown.ts": 950, "short.ts": 300 }, limits)).toEqual({ "shrunk.ts": 1_500, "grown.ts": 900 });
});
