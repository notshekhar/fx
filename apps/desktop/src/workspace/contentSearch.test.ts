import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { searchContents, type ContentSearchInput, type RipgrepRunner } from "./contentSearch";

const hasRipgrep = spawnSync("rg", ["--version"]).status === 0;
let root = "";

beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "oren-search-"));
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "a.ts"), "const héllo = 1;\nconst helloWorld = 2;\nHELLO();\n");
    writeFileSync(join(root, "src", "b.txt"), "nothing here\n");
    writeFileSync(join(root, "bin.dat"), Buffer.from([104, 101, 108, 108, 111, 0, 1, 2]));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const input = (overrides: Partial<ContentSearchInput>): ContentSearchInput => ({
    cwd: root,
    query: "hello",
    limit: 50,
    caseSensitive: false,
    wholeWord: false,
    useRegex: false,
    ...overrides,
});

/** Both engines must give the same answer; the walk stands in when rg is missing. */
const noRipgrep: RipgrepRunner = async () => null;
const engines: [string, RipgrepRunner | undefined][] = [
    ...(hasRipgrep ? [["ripgrep", undefined] as [string, undefined]] : []),
    ["walk", noRipgrep],
];

for (const [name, runner] of engines) {
    describe(`searchContents (${name})`, () => {
        test("finds lines case-insensitively, with UTF-16 ranges, skipping binaries", async () => {
            const result = await searchContents(input({ query: "lo" }), runner);
            const rows = result.matches.map((m) => `${m.path}:${m.lineNumber}`).sort();
            expect(rows).toEqual(["src/a.ts:1", "src/a.ts:2", "src/a.ts:3"]);
            const first = result.matches.find((m) => m.lineNumber === 1)!;
            // "héllo": é is two bytes in UTF-8 but one JS char, so "lo" starts at 9.
            expect(first.matchRanges).toEqual([{ start: 9, end: 11 }]);
            expect(first.lineContent.slice(9, 11)).toBe("lo");
        });

        test("case-sensitive and whole-word narrow the result", async () => {
            const sensitive = await searchContents(input({ query: "HELLO", caseSensitive: true }), runner);
            expect(sensitive.matches.map((m) => m.lineNumber)).toEqual([3]);
            const word = await searchContents(input({ query: "hello", wholeWord: true }), runner);
            expect(word.matches.map((m) => m.lineNumber)).toEqual([3]);
        });

        test("an invalid regex is searched as a literal and says why", async () => {
            const result = await searchContents(input({ query: "hello(", useRegex: true }), runner);
            expect(result.matches.map((m) => m.lineNumber)).toEqual([3]);
            expect(result.regexFallbackError).toBeString();
        });

        test("stops at the limit and reports truncation", async () => {
            const result = await searchContents(input({ query: "l", limit: 2 }), runner);
            expect(result.matches.length).toBe(2);
            expect(result.truncated).toBe(true);
        });
    });
}
