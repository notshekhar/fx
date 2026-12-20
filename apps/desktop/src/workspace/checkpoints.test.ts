/** Checkpoints against real repositories: what a capture saves, a diff shows and a restore puts back. */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import {
    captureCheckpoint,
    changedFiles,
    checkpointRef,
    diffCheckpoints,
    isGitRepository,
    restoreCheckpoint,
} from "./checkpoints";
import { tempDir, testRepo } from "./testRepo";

describe("checkpoints", () => {
    test("a capture leaves the person's index, HEAD and branches alone", async () => {
        const repo = testRepo();
        repo.write("staged.txt", "staged\n");
        repo.git("add", "staged.txt");
        repo.write("loose.txt", "untracked\n");
        const statusBefore = repo.git("status", "--porcelain");
        const headBefore = repo.git("rev-parse", "HEAD");

        expect(await captureCheckpoint(repo.dir, checkpointRef("t1", 0))).toBe(true);

        expect(repo.git("status", "--porcelain")).toBe(statusBefore);
        expect(repo.git("rev-parse", "HEAD")).toBe(headBefore);
        expect(repo.git("branch", "--format=%(refname:short)")).toBe("main");
        // The snapshot has the untracked file too.
        expect(repo.git("show", `${checkpointRef("t1", 0)}:loose.txt`)).toBe("untracked");
    });

    test("the diff between two turns is that turn's work, file by file", async () => {
        const repo = testRepo();
        await captureCheckpoint(repo.dir, checkpointRef("t1", 0));
        repo.write("README.md", "hello\nworld\n");
        repo.write("new.txt", "new\n");
        await captureCheckpoint(repo.dir, checkpointRef("t1", 1));

        const diff = await diffCheckpoints(repo.dir, checkpointRef("t1", 0), checkpointRef("t1", 1));
        expect(diff).toContain("+world");
        expect(diff).toContain("new file mode");
        expect(await changedFiles(repo.dir, checkpointRef("t1", 0), checkpointRef("t1", 1))).toEqual([
            { path: "README.md", kind: "modified", additions: 1, deletions: 0 },
            { path: "new.txt", kind: "added", additions: 1, deletions: 0 },
        ]);
    });

    test("a restore writes back what the checkpoint had and deletes what was made since", async () => {
        const repo = testRepo();
        repo.write("notes.txt", "kept\n");
        await captureCheckpoint(repo.dir, checkpointRef("t1", 0));
        repo.write("README.md", "changed\n");
        rmSync(join(repo.dir, "notes.txt"));
        repo.write("made-later.txt", "later\n");

        expect(await restoreCheckpoint(repo.dir, checkpointRef("t1", 0))).toBe(true);

        expect(readFileSync(join(repo.dir, "README.md"), "utf8")).toBe("hello\n");
        expect(readFileSync(join(repo.dir, "notes.txt"), "utf8")).toBe("kept\n");
        expect(existsSync(join(repo.dir, "made-later.txt"))).toBe(false);
    });

    test("a project in a subfolder snapshots and restores only itself", async () => {
        const repo = testRepo();
        mkdirSync(join(repo.dir, "app"));
        repo.write("app/main.ts", "one\n");
        const app = join(repo.dir, "app");
        await captureCheckpoint(app, checkpointRef("t1", 0));
        repo.write("app/main.ts", "two\n");
        repo.write("outside.txt", "not the project's\n");

        await restoreCheckpoint(app, checkpointRef("t1", 0));

        expect(readFileSync(join(app, "main.ts"), "utf8")).toBe("one\n");
        expect(readFileSync(join(repo.dir, "outside.txt"), "utf8")).toBe("not the project's\n");
    });

    test("a folder outside any repository has no checkpoints", async () => {
        const dir = tempDir();
        expect(await isGitRepository(dir)).toBe(false);
        expect(await captureCheckpoint(dir, checkpointRef("t1", 0))).toBe(false);
    });
});
