/** The diff panel's Commits source against a real repository. */
import { describe, expect, test } from "bun:test";

import { commitPatch, listCommits } from "./commits";
import { tempDir, testRepo } from "./testRepo";

describe("commits", () => {
    test("lists the newest commits first, and shows one commit's own patch", async () => {
        const repo = testRepo();
        repo.write("a.txt", "a | with | pipes\n");
        repo.git("add", ".");
        repo.git("commit", "-qm", "add a | b");

        const commits = await listCommits(repo.dir);
        expect(commits.map((commit) => commit.subject)).toEqual(["add a | b", "first"]);
        expect(commits[0]!.author).toBe("Test");

        const patch = await commitPatch(repo.dir, commits[0]!.sha);
        expect(patch).toContain("+a | with | pipes");
        expect(patch).not.toContain("README.md");
    });

    test("a folder with no history lists nothing, and a non-id is refused", async () => {
        const dir = tempDir();
        expect(await listCommits(dir)).toEqual([]);
        await expect(commitPatch(dir, "HEAD; rm -rf /")).rejects.toThrow("not a commit id");
    });
});
