/** Worktrees and branches against real repositories. */
import { describe, expect, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { basename, join } from "node:path";

import { createRef, createWorktree, pull, removeWorktree, switchRef, withBranchPrefix } from "./worktrees";
import { tempDir, testRepo } from "./testRepo";

describe("worktrees", () => {
    test("a new worktree goes under <root>/<project>/<branch> on a new branch from the base", async () => {
        const repo = testRepo();
        const root = tempDir("oren-worktrees-");
        const worktree = await createWorktree({ cwd: repo.dir, refName: "main", newRefName: "oren/1a2b3c4d", path: null, root });

        expect(worktree).toEqual({ path: join(root, basename(repo.dir), "oren-1a2b3c4d"), refName: "oren/1a2b3c4d" });
        expect(existsSync(join(worktree.path, "README.md"))).toBe(true);
        expect(repo.git("-C", worktree.path, "branch", "--show-current")).toBe("oren/1a2b3c4d");
    });

    test("a worktree with uncommitted work is kept unless removal is confirmed", async () => {
        const repo = testRepo();
        const worktree = await createWorktree({ cwd: repo.dir, refName: "main", newRefName: "oren/dirty", path: null, root: tempDir() });
        await Bun.write(join(worktree.path, "wip.txt"), "unsaved work\n");

        await expect(removeWorktree({ cwd: repo.dir, path: worktree.path })).rejects.toThrow("uncommitted changes");
        expect(existsSync(worktree.path)).toBe(true);

        await removeWorktree({ cwd: repo.dir, path: worktree.path, force: true });
        expect(existsSync(worktree.path)).toBe(false);
        // The branch outlives its worktree.
        expect(repo.git("branch", "--list", "oren/dirty")).toContain("oren/dirty");
    });

    test("a worktree folder deleted by hand is removed by pruning git's record of it", async () => {
        const repo = testRepo();
        const worktree = await createWorktree({ cwd: repo.dir, refName: "main", newRefName: "oren/gone", path: null, root: tempDir() });
        rmSync(worktree.path, { recursive: true, force: true });

        await removeWorktree({ cwd: repo.dir, path: worktree.path });
        expect(repo.git("worktree", "list")).not.toContain(worktree.path);
    });

    test("a remote branch is switched to as a local branch tracking it", async () => {
        const upstream = testRepo();
        upstream.git("branch", "feature");
        const clone = tempDir();
        upstream.git("clone", "-q", upstream.dir, clone);

        expect(await switchRef(clone, "origin/feature")).toEqual({ refName: "feature" });
        expect(upstream.git("-C", clone, "rev-parse", "--abbrev-ref", "feature@{upstream}")).toBe("origin/feature");
    });

    test("pull fast-forwards, and says when there was nothing new", async () => {
        const upstream = testRepo();
        const clone = tempDir();
        upstream.git("clone", "-q", upstream.dir, clone);
        expect((await pull(clone)).status).toBe("skipped_up_to_date");

        upstream.write("more.txt", "more\n");
        upstream.git("add", ".");
        upstream.git("commit", "-qm", "more");
        expect(await pull(clone)).toEqual({ status: "pulled", refName: "main", upstreamRef: "origin/main" });
        expect(existsSync(join(clone, "more.txt"))).toBe(true);
    });

    test("creating a branch can switch to it", async () => {
        const repo = testRepo();
        await createRef(repo.dir, "topic", true);
        expect(repo.git("branch", "--show-current")).toBe("topic");
    });

    test("a custom prefix replaces oren's own, and an empty one drops it", () => {
        expect(withBranchPrefix("oren/1a2b3c4d", "shekhar")).toBe("shekhar/1a2b3c4d");
        expect(withBranchPrefix("oren/1a2b3c4d", "")).toBe("1a2b3c4d");
        expect(withBranchPrefix("my-branch", "shekhar")).toBe("my-branch");
    });
});
