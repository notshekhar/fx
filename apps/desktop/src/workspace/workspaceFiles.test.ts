import { describe, expect, test } from "bun:test";
import type { Dirent } from "node:fs";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { browseFilesystem, listWorkspaceEntries } from "./workspaceFiles";

/**
 * A project with one directory whose read never answers.
 *
 * That is what an iCloud-evicted (`dataless`) folder does while iCloud is
 * backed up, and it cannot be produced on demand in a test — so the real tree
 * is read from disk and only that one directory's read is held open.
 */
function projectWithStalledDirectory() {
    const root = mkdtempSync(join(tmpdir(), "oren-list-"));
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "app.ts"), "");
    mkdirSync(join(root, "evicted.xcodeproj"));
    writeFileSync(join(root, "README.md"), "");

    const stalled = join(root, "evicted.xcodeproj");
    let stalledReads = 0;
    const read = (directory: string): Promise<Dirent[]> => {
        if (directory === stalled) {
            stalledReads += 1;
            return new Promise<Dirent[]>(() => {});
        }
        return readdir(directory, { withFileTypes: true });
    };
    return { root, read, stalledReads: () => stalledReads };
}

describe("listWorkspaceEntries", () => {
    test("a directory whose read never returns is skipped, not waited on forever", async () => {
        const project = projectWithStalledDirectory();
        try {
            const started = performance.now();
            const first = await listWorkspaceEntries(project.root, project.read);
            expect(performance.now() - started).toBeLessThan(4_000);
            expect(first.entries.map((entry) => entry.path).sort()).toEqual([
                "README.md",
                "evicted.xcodeproj",
                "src",
                "src/app.ts",
            ]);

            // Still stalled: the next listing must not start a second read that
            // would hold another threadpool thread.
            const again = performance.now();
            await listWorkspaceEntries(project.root, project.read);
            expect(performance.now() - again).toBeLessThan(500);
            expect(project.stalledReads()).toBe(1);
        } finally {
            rmSync(project.root, { recursive: true, force: true });
        }
    }, 10_000);
});

describe("browseFilesystem", () => {
    test("a folder has one spelling, however it was typed, so it is one project", async () => {
        const root = mkdtempSync(join(tmpdir(), "oren-browse-"));
        mkdirSync(join(root, "app"));
        for (const typed of [`${root}/`, `${root}//`, `${root}/app/../`]) {
            expect(await browseFilesystem(typed, undefined)).toEqual({
                parentPath: root,
                entries: [{ name: "app", fullPath: join(root, "app") }],
            });
        }
        rmSync(root, { recursive: true, force: true });
    });

    test("files are listed when asked for, hidden ones never", async () => {
        const root = mkdtempSync(join(tmpdir(), "oren-browse-"));
        mkdirSync(join(root, "app"));
        writeFileSync(join(root, "shop.db"), "");
        writeFileSync(join(root, ".secret"), "");
        expect(await browseFilesystem(`${root}/`, undefined, true)).toEqual({
            parentPath: root,
            entries: [{ name: "app", fullPath: join(root, "app") }],
            files: [{ name: "shop.db", fullPath: join(root, "shop.db") }],
        });
        rmSync(root, { recursive: true, force: true });
    });
});
