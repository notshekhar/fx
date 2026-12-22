import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { status } from "./git";

let repo: string;

function git(...args: string[]): void {
    const result = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo });
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
}

const write = (name: string, lines: string[]): void => writeFileSync(join(repo, name), `${lines.join("\n")}\n`);
const LINES = ["one", "two", "three", "four", "five", "six"];

beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "oren-git-status-"));
    git("init", "-q");
    write("old name.txt", LINES);
    write("é.txt", LINES);
    git("add", ".");
    git("commit", "-qm", "start");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe("line counts in the changes panel", () => {
    test("a renamed file is counted under its new name", async () => {
        renameSync(join(repo, "old name.txt"), join(repo, "new name.txt"));
        write("new name.txt", [...LINES, "seven"]);
        git("add", "-A");
        const { workingTree, changes } = await status(repo);
        expect(workingTree.files).toEqual([{ path: "new name.txt", insertions: 1, deletions: 0 }]);
        expect(changes).toMatchObject([{ path: "new name.txt", originalPath: "old name.txt", stagedInsertions: 1 }]);
    });

    test("a name outside ASCII keeps its counts and its spelling", async () => {
        write("é.txt", [...LINES, "seven"]);
        write("ü new.txt", ["x"]);
        const { workingTree, changes } = await status(repo);
        expect(workingTree.files).toEqual([
            { path: "é.txt", insertions: 1, deletions: 0 },
            { path: "ü new.txt", insertions: 0, deletions: 0 },
        ]);
        expect(changes.find((change) => change.path === "é.txt")).toMatchObject({ unstagedInsertions: 1 });
    });

    test("a rename does not swallow the file after it", async () => {
        renameSync(join(repo, "old name.txt"), join(repo, "a.txt"));
        write("é.txt", LINES.slice(1));
        git("add", "-A");
        const { workingTree } = await status(repo);
        expect(workingTree.files).toEqual([
            { path: "a.txt", insertions: 0, deletions: 0 },
            { path: "é.txt", insertions: 0, deletions: 1 },
        ]);
    });
});
