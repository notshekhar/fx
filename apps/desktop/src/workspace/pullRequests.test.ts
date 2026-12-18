import { afterAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { listPullRequests } from "./pullRequests";

const hasGh = (() => {
    try {
        execFileSync("gh", ["--version"], { stdio: "ignore" });
        return true;
    } catch {
        return false;
    }
})();

/** Real `gh` against real folders: both failures happen before any network call. */
describe.skipIf(!hasGh)("listing pull requests in a folder that has none", () => {
    const root = mkdtempSync(join(tmpdir(), "fx-prs-"));
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    test("a plain folder says it is not a git repository", async () => {
        const cwd = join(root, "notes");
        execFileSync("mkdir", [cwd]);
        await expect(listPullRequests({ cwd })).rejects.toThrow(
            "notes is not a git repository, so it has no pull requests. Pick another project.",
        );
    });

    test("a repository without a remote says it has no GitHub remote", async () => {
        const cwd = join(root, "local-only");
        execFileSync("git", ["init", "-q", cwd]);
        await expect(listPullRequests({ cwd })).rejects.toThrow(
            "local-only has no GitHub remote, so it has no pull requests. Pick another project.",
        );
    });
});
